const app = getApp();
const { SONGS } = require('../../data/songs.js');
const { buildPlan, midiToJianpu } = require('../../utils/plan.js');
const { buildImportedPlan } = require('../../utils/songplan.js');
const { getSong } = require('../../utils/songstore.js');
const { WindowedPitchAnalyzer } = require('../../utils/pitch.js');
const { liveComparison, PracticeComparison } = require('../../utils/comparison.js');
const { createAudioEngine } = require('../../utils/audio.js');
const { createPcmRecorder, ensureRecordPermission, hasRecorder, REQUEST_SAMPLE_RATE } = require('../../utils/recorder.js');
const { createPianoPlayer } = require('../../utils/piano.js');
const {
    RELEASE,
    FEED_INTERVAL_MS,
    LOOKAHEAD_SECONDS,
    BPM_MIN,
    BPM_MAX,
    countInInfo,
    buildClicks,
    speedForBpm,
    clampBpm,
    ClickFeed,
} = require('../../utils/metronome.js');

/** 起音时长与间隙，语义同网页版 transport.ts::start：起音 0.6s → 停 300ms → 预备拍。 */
const CUE_SECONDS = 0.6;
const CUE_GAP_SECONDS = 0.3;

const ACCIDENTAL_TEXT = { sharp: '#', flat: 'b', natural: '♮', 'double-sharp': '##', 'double-flat': 'bb' };

/** 音符 → 简谱显示要素。导入曲用网页端解析时按调号算好的 degree；内置曲回落到 C 大调换算。 */
function noteDisplay(note) {
    if (note.degree && note.degree.number) {
        return {
            digit: String(note.degree.number),
            accidental: ACCIDENTAL_TEXT[note.degree.accidental] || '',
            dotsAbove: Math.max(0, note.degree.octaveShift),
            dotsBelow: Math.max(0, -note.degree.octaveShift),
            dashes: note.shape ? note.shape.sustains : 0,
            beams: note.shape ? note.shape.beams : 0,
            augDot: !!(note.shape && note.shape.dots > 0),
        };
    }
    const jianpu = midiToJianpu(note.pitch);
    return {
        digit: jianpu.digit,
        accidental: jianpu.diatonic ? '' : '#',
        dotsAbove: Math.max(0, jianpu.octave),
        dotsBelow: Math.max(0, -jianpu.octave),
        dashes: note.beats > 1 ? Math.round(note.beats) - 1 : 0,
        beams: 0,
        augDot: false,
    };
}

function buildScoreRows(plan) {
    const measures = [];
    for (const note of plan.notes) {
        const item = { key: note.key, ...noteDisplay(note) };
        let row = measures[measures.length - 1];
        if (!row || row.measure !== note.measure) {
            row = { measure: note.measure, notes: [] };
            measures.push(row);
        }
        row.notes.push(item);
    }
    return measures;
}

Page({
    data: {
        branding: null,
        songTitle: '',
        roleName: '',
        scoreRows: [],
        phase: 'ready', // ready | leadin | practicing | finished | denied | unsupported
        phaseText: '',
        currentNoteKey: '',
        statusText: '',
        statusKind: '', // correct | off | neutral
        centsOffset: 50, // 0..100，50 居中
        progress: 0,
        leadinBeat: 0,
        countinBeats: [1, 2, 3, 4],
        audioAvailable: true,
        micSupported: true,
        demoMode: false,
        notice: '',
        measureCount: 0,
        // 节拍器 / 钢琴（两个开关相互独立，默认均关闭）
        bpm: 90,
        bpmMin: BPM_MIN,
        bpmMax: BPM_MAX,
        bpmAssumed: false,
        metronomeOn: false,
        pianoOn: false,
        pianoAvailable: true,
        settingsLocked: false,
        previewing: false,
    },

    onLoad(options) {
        // 页面渲染所需数据必须最先落地：任何能力探测失败都不能导致整页白屏
        const branding = app.globalData.branding || {};
        const role = (options && options.role) || 'S';
        const roleText = ((branding.select || {}).parts || []).find((p) => p.id === role);
        const micSupported = hasRecorder();
        const songId = options && options.songId;

        // 导入曲（imp- 前缀）走 vendor 的 compilePerformance；内置示例曲走 data/songs.js
        let songTitle;
        let bpmDefault;
        let bpmAssumed;
        if (songId && songId.indexOf('imp-') === 0) {
            const model = getSong(songId);
            if (!model || !model.mapping) {
                // 未确认声部的导入曲：先去映射页，不能静默练错声部
                wx.redirectTo({ url: '/pages/mapping/mapping?id=' + songId });
                return;
            }
            this.imported = true;
            this.model = model;
            this.songId = songId;
            this.plan = buildImportedPlan(model, role, 1);
            songTitle = model.title;
            bpmDefault = model.meta.bpmDefault;
            bpmAssumed = model.meta.bpmAssumed;
        } else {
            const song = SONGS.find((s) => s.id === songId) || SONGS[0];
            this.imported = false;
            this.song = song;
            this.songId = song.id;
            this.plan = buildPlan(song, role);
            songTitle = song.title;
            bpmDefault = song.tempos[0].bpm;
            bpmAssumed = false;
        }
        this.role = role;
        this.bpmDefault = bpmDefault;
        this.bpm = clampBpm(bpmDefault);
        this.beatsPerMeasure = this.plan.beatsPerMeasure;
        this.measureCount = this.plan.measureCount || this.plan.measures.length;
        this.firstPitch = this.plan.firstPitch;
        this.engine = createAudioEngine();
        this.piano = createPianoPlayer(this.engine);
        this.analyzer = new WindowedPitchAnalyzer(REQUEST_SAMPLE_RATE);
        this.recorder = null; // 懒创建：仅在用户点击「开始练唱」后初始化
        this.clicks = buildClicks(this.plan);
        this.clickFeed = null;
        this.noteIndex = 0;
        this.attempt = 0;
        this.comparison = null;
        this.recordAnchor = null;
        this.planStartClock = null;
        this.timer = null;
        this.feedTimer = null;

        const practiceText = branding.practice || {};
        // 录音、音频播放、钢琴采样是三个独立能力，缺失哪项就如实说明哪项
        const notices = [];
        if (!micSupported) notices.push(practiceText.micUnsupported || '');
        if (!this.engine.available) notices.push(practiceText.audioUnsupported || '');
        if (!this.piano.supported()) notices.push(practiceText.pianoUnsupported || '');
        const notice = notices.filter(Boolean).join(' ');

        this.setData({
            branding,
            songTitle,
            roleName: (roleText && roleText.name) || role,
            scoreRows: buildScoreRows(this.plan),
            measureCount: this.measureCount,
            countinBeats: Array.from({ length: countInInfo(this.plan, 0).count }, (v, k) => k + 1),
            audioAvailable: this.engine.available,
            micSupported,
            demoMode: !micSupported,
            notice,
            phaseText: '',
            bpm: this.bpm,
            bpmAssumed,
            pianoAvailable: this.piano.supported(),
        });
        try {
            wx.setNavigationBarTitle({ title: songTitle + ' · ' + ((roleText && roleText.name) || role) });
        } catch (err) {
            /* 部分宿主不支持动态标题，沿用 app.json 默认标题 */
        }
    },

    /** 首次开始练唱时才向系统申请录音器实例（并失败可见，而非静默白屏）。 */
    ensureRecorder() {
        if (this.recorder) return this.recorder;
        this.recorder = createPcmRecorder({
            onBlock: (block, firstFrame) => this.handleBlock(block, firstFrame),
            onError: () => this.handleMicFailure(),
            onInterruption: () => this.handleInterruption(),
        });
        return this.recorder;
    },

    onUnload() { this.releaseResources(false); },
    onHide() { this.releaseResources(true); },

    onShow() {
        // 退后台或跳到设置页会关闭音频上下文；回到页面时重建，避免起音永久失效
        if (!this.engine || !this.engine.available) {
            this.engine = createAudioEngine();
            this.piano = createPianoPlayer(this.engine);
            this.setData({
                audioAvailable: this.engine.available,
                pianoAvailable: this.piano.supported(),
            });
        }
    },

    releaseResources(isHide) {
        this.clearTimers();
        if (this.recorder) this.recorder.stop();
        if (this.piano) this.piano.stopAll();
        if (this.engine) this.engine.close();
        // 成绩仅保留当前会话：离开练唱页即丢弃分析证据
        this.comparison = null;
        this.demo = false;
        if (isHide) {
            // 页面仍存在但失去焦点：回到就绪态，避免残留「练习中」假象
            this.setData({
                phase: 'ready',
                phaseText: '',
                statusText: '',
                statusKind: 'neutral',
                progress: 0,
                currentNoteKey: '',
                settingsLocked: false,
                previewing: false,
            });
        }
    },

    clearTimers() {
        if (this.timer) { clearInterval(this.timer); this.timer = null; }
        if (this.feedTimer) { clearInterval(this.feedTimer); this.feedTimer = null; }
    },

    /** BPM 变化 → 重建整份计划（时间线、拍秒、节拍点），练唱与节拍器永远同源。 */
    rebuildPlan() {
        const speed = speedForBpm(this.bpmDefault, this.bpm);
        this.plan = this.imported
            ? buildImportedPlan(this.model, this.role, speed)
            : buildPlan(this.song, this.role, speed);
        this.firstPitch = this.plan.firstPitch;
        this.beatsPerMeasure = this.plan.beatsPerMeasure;
        this.measureCount = this.plan.measureCount || this.plan.measures.length;
        this.clicks = buildClicks(this.plan);
        this.setData({
            scoreRows: buildScoreRows(this.plan),
            measureCount: this.measureCount,
            countinBeats: Array.from({ length: countInInfo(this.plan, 0).count }, (v, k) => k + 1),
            bpm: this.bpm,
        });
    },

    handleBpmStep(e) {
        if (this.data.settingsLocked) return;
        const delta = Number(e.currentTarget.dataset.delta) || 0;
        this.bpm = clampBpm(this.bpm + delta);
        this.rebuildPlan();
    },

    handleBpmInput(e) {
        if (this.data.settingsLocked) return;
        const value = Number(e.detail.value);
        if (!Number.isFinite(value)) return;
        this.bpm = clampBpm(value);
        this.rebuildPlan();
    },

    toggleMetronome() {
        if (this.data.settingsLocked) return;
        this.setData({ metronomeOn: !this.data.metronomeOn });
    },

    togglePiano() {
        if (this.data.settingsLocked) return;
        if (!this.piano.supported()) {
            const text = this.data.branding.practice || {};
            this.setData({ notice: text.pianoUnsupported || '' });
            return;
        }
        this.setData({ pianoOn: !this.data.pianoOn });
    },

    /** 试听旋律：真实采样优先；采样不可用时明确告知并用合成音顶替（不冒充采样）。 */
    async handlePreview() {
        if (this.data.previewing || this.data.settingsLocked) return;
        const text = this.data.branding.practice || {};
        this.setData({ previewing: true });
        try {
            if (this.piano.supported()) {
                await this.piano.prepare(this.plan.notes);
                const at = this.engine.now() + 0.1;
                const count = this.piano.scheduleAll(this.plan.notes, at);
                this.setData({ phaseText: text.previewWithSamples || '', notice: '' });
                // 结束后释放试听状态
                setTimeout(() => {
                    this.piano.stopAll();
                    this.setData({ previewing: false, phaseText: '' });
                }, (this.plan.durationSeconds + RELEASE + 0.3) * 1000);
                if (!count) throw new Error('没有可播放的音符');
            } else {
                // 降级：合成音只作时间线参考，明确提示不是钢琴采样
                const at = this.engine.now() + 0.1;
                for (const note of this.plan.notes) {
                    this.engine.playTone(
                        note.pitch,
                        Math.max(0.12, note.endSeconds - note.startSeconds),
                        at + note.startSeconds,
                    );
                }
                this.setData({
                    notice: text.previewFallback || '',
                    previewing: false,
                });
            }
        } catch (err) {
            this.piano.stopAll();
            this.setData({
                previewing: false,
                phaseText: '',
                notice: (text.pianoFailed || '') + (err && err.message ? '（' + err.message + '）' : ''),
            });
        }
    },

    handleCue() {
        if (!this.engine.available || this.data.phase === 'leadin' || this.data.phase === 'practicing') return;
        if (this.piano.supported() && this.piano.decodedCount > 0) {
            this.piano.scheduleCue(this.firstPitch, this.engine.now() + 0.05);
        } else {
            this.engine.playTone(this.firstPitch, CUE_SECONDS);
        }
    },

    async handleStart() {
        if (this.data.phase === 'leadin' || this.data.phase === 'practicing') return;
        const text = this.data.branding.practice || {};
        if (this.data.demoMode || !this.data.micSupported) {
            // 无录音能力：只走时间线与谱面跟随，不采集、不评分、不产出成绩
            await this.beginAttempt({ demo: true });
            return;
        }
        try {
            await ensureRecordPermission();
            this.ensureRecorder();
        } catch (err) {
            if (err && err.code === 'RECORDER_UNAVAILABLE') {
                // 宿主没有录音接口（预览环境/低版本基础库）：降级为跟谱演示
                this.setData({
                    demoMode: true,
                    micSupported: false,
                    notice: text.micUnsupported || '',
                });
                await this.beginAttempt({ demo: true });
                return;
            }
            this.setData({ phase: 'denied', phaseText: text.micDenied || '' });
            // 引导到设置页开启录音权限（部分宿主无该接口，忽略失败）
            try {
                if (typeof wx.openSetting === 'function') wx.openSetting();
            } catch (openErr) {
                /* 不支持设置页时仅提示 */
            }
            return;
        }
        await this.beginAttempt();
    },

    async beginAttempt(options) {
        const demo = !!(options && options.demo);
        this.demo = demo;
        this.attempt += 1;
        this.analyzer = new WindowedPitchAnalyzer(REQUEST_SAMPLE_RATE);
        this.comparison = demo ? null : new PracticeComparison(
            this.plan, this.songId, this.attempt, REQUEST_SAMPLE_RATE,
            { seconds: 0, calibrated: false },
        );

        // 开始即冻结一份计划：本次尝试期间设置不可改，避免新旧数据混入
        const plan = this.plan;
        const clicks = this.clicks;
        this.setData({ settingsLocked: true });

        // 钢琴采样需异步解码；失败时如实提示并关闭跟唱，不阻塞练唱本身
        if (this.data.pianoOn && this.piano.supported()) {
            try {
                await this.piano.prepare(plan.notes);
            } catch (err) {
                const text = this.data.branding.practice || {};
                this.setData({
                    pianoOn: false,
                    notice: (text.pianoFailed || '') + (err && err.message ? '（' + err.message + '）' : ''),
                });
            }
        }

        const t0 = this.engine.now() + 0.05;
        const count = countInInfo(plan, 0);
        const countStart = t0 + CUE_SECONDS + RELEASE + CUE_GAP_SECONDS;
        this.planStartClock = countStart + count.count * count.step;

        // 调度起音与预备拍（音频时钟调度，不用消息到达时间推测拍位）
        if (this.engine.available) {
            if (this.data.pianoOn && this.piano.supported() && this.piano.decodedCount > 0) {
                this.piano.scheduleCue(this.firstPitch, t0);
            } else {
                this.engine.playTone(this.firstPitch, CUE_SECONDS, t0);
            }
            for (let k = 0; k < count.count; k++) {
                this.engine.playClick(countStart + k * count.step, k === 0);
            }
        }

        // 持续节拍器：40ms 轮询 + 200ms 前瞻，音频时钟为唯一权威
        this.clickFeed = new ClickFeed(clicks, {
            base: this.planStartClock,
            now: () => this.engine.now(),
            emit: (at, click) => this.engine.playClick(at, click.down),
            lookahead: LOOKAHEAD_SECONDS,
        });
        this.noteIndex = 0;
        if (this.recorder) this.recorder.start();
        this.recordAnchor = this.engine.now();
        this.setData({
            phase: 'leadin',
            statusText: '',
            statusKind: 'neutral',
            progress: 0,
            countinBeats: Array.from({ length: count.count }, (v, k) => k + 1),
        });
        this.timer = setInterval(() => this.tick(), 100);
        this.feedTimer = setInterval(() => this.feedAudio(), FEED_INTERVAL_MS);
        this.feedAudio();
    },

    /** 前瞻喂拍：持续节拍器与钢琴跟唱各自独立，互不影响。 */
    feedAudio() {
        if (this.data.phase !== 'leadin' && this.data.phase !== 'practicing') return;
        if (this.data.metronomeOn && this.clickFeed) this.clickFeed.feed();
        if (!this.data.pianoOn || !this.piano.supported()) return;
        const horizon = this.engine.now() + LOOKAHEAD_SECONDS;
        while (this.noteIndex < this.plan.notes.length) {
            const note = this.plan.notes[this.noteIndex];
            if (this.planStartClock + note.startSeconds >= horizon) break;
            this.piano.scheduleNote(note, this.planStartClock);
            this.noteIndex += 1;
        }
    },

    tick() {
        const seconds = this.engine.now() - this.planStartClock;
        if (seconds < 0) {
            const count = countInInfo(this.plan, 0);
            const lead = Math.ceil(-seconds / count.step);
            this.setData({
                leadinBeat: Math.min(count.count, Math.max(1, lead)),
                phase: 'leadin',
            });
            return;
        }
        if (this.data.phase !== 'practicing') {
            const text = this.data.branding.practice || {};
            this.setData({
                phase: 'practicing',
                statusText: this.demo ? (text.demoRunning || '') : '',
                statusKind: 'neutral',
            });
        }
        if (seconds >= this.plan.durationSeconds) {
            this.finishAttempt();
            return;
        }
        const note = this.plan.notes.find((n) => n.startSeconds <= seconds && n.endSeconds > seconds);
        this.setData({
            currentNoteKey: note ? note.key : '',
            progress: Math.min(100, (seconds / this.plan.durationSeconds) * 100),
        });
    },

    handleBlock(block, firstFrame) {
        if (this.data.phase !== 'leadin' && this.data.phase !== 'practicing') return;
        const pushed = this.analyzer.push(block, firstFrame);
        if (pushed.gap && this.comparison) {
            this.comparison.gap({
                from: this.clockOfAudio(pushed.gap.from),
                to: this.clockOfAudio(pushed.gap.to),
            });
        }
        for (const frame of pushed.frames) {
            const planSeconds = this.clockOfAudio(frame.audioTime);
            const active = this.data.phase === 'practicing' && planSeconds >= 0;
            if (this.comparison) this.comparison.add(frame, planSeconds, active);
            if (active) this.showLive(frame, planSeconds);
        }
    },

    /** 分析帧的采样时间 → 计划时间线（秒）。 */
    clockOfAudio(audioTime) {
        return audioTime + (this.recordAnchor - this.planStartClock);
    },

    showLive(frame, planSeconds) {
        const live = liveComparison(this.plan, frame, planSeconds, REQUEST_SAMPLE_RATE);
        const text = this.data.branding.practice;
        const map = {
            correct: { t: text.statusCorrect, k: 'correct' },
            sharp: { t: text.statusSharp, k: 'off' },
            flat: { t: text.statusFlat, k: 'off' },
            'octave-high': { t: text.statusOctaveHigh, k: 'off' },
            'octave-low': { t: text.statusOctaveLow, k: 'off' },
            silent: { t: text.statusSilent, k: 'neutral' },
            uncertain: { t: text.statusUncertain, k: 'neutral' },
            transition: { t: text.statusTransition, k: 'neutral' },
            'rest-voice': { t: text.statusRest, k: 'neutral' },
        };
        const shown = map[live.state] || { t: '', k: 'neutral' };
        const cents = live.cents === undefined ? 0 : Math.max(-100, Math.min(100, live.cents));
        this.setData({
            statusText: shown.t,
            statusKind: shown.k,
            centsOffset: (cents + 100) / 2,
            currentNoteKey: live.key || this.data.currentNoteKey,
        });
    },

    handleMicFailure() {
        this.setData({ phase: 'denied', phaseText: this.data.branding.practice.micDenied, settingsLocked: false });
        this.clearTimers();
        if (this.piano) this.piano.stopAll();
    },

    handleInterruption() {
        // 系统音频中断：停止本次尝试，保留看谱与起音功能
        if (this.recorder) this.recorder.stop();
        this.clearTimers();
        if (this.piano) this.piano.stopAll();
        this.setData({
            phase: 'ready',
            phaseText: '',
            statusText: '',
            statusKind: 'neutral',
            settingsLocked: false,
        });
    },

    handleStop() {
        if (this.data.phase !== 'leadin' && this.data.phase !== 'practicing') return;
        this.finishAttempt();
    },

    finishAttempt() {
        this.clearTimers();
        if (this.recorder) this.recorder.stop();
        if (this.piano) this.piano.stopAll();
        this.setData({ settingsLocked: false });
        if (this.demo) {
            // 跟谱演示不产生任何评分数据，直接回到就绪态并如实说明
            this.demo = false;
            const text = this.data.branding.practice || {};
            this.setData({
                phase: 'ready',
                phaseText: '',
                statusText: '',
                statusKind: 'neutral',
                progress: 0,
                currentNoteKey: '',
                notice: text.demoFinished || '',
            });
            return;
        }
        const result = this.comparison ? this.comparison.result() : null;
        this.comparison = null;
        if (!result) {
            // 没有有效分析数据（如刚点开始就结束）：回到就绪态，不产出空总结
            this.setData({ phase: 'ready', phaseText: '', statusText: '', statusKind: 'neutral' });
            return;
        }
        app.globalData.lastPractice = {
            result,
            songTitle: this.data.songTitle,
            roleName: this.data.roleName,
            songId: this.songId,
            role: this.role,
            attempt: this.attempt,
        };
        wx.redirectTo({ url: '/pages/result/result' });
    },
});
