const app = getApp();
const { SONGS } = require('../../data/songs.js');
const { buildPlan, midiToJianpu, firstPitchOf } = require('../../utils/plan.js');
const { buildImportedPlan } = require('../../utils/songplan.js');
const { getSong } = require('../../utils/songstore.js');
const { WindowedPitchAnalyzer } = require('../../utils/pitch.js');
const { liveComparison, PracticeComparison } = require('../../utils/comparison.js');
const { createAudioEngine } = require('../../utils/audio.js');
const { createPcmRecorder, ensureRecordPermission, hasRecorder, REQUEST_SAMPLE_RATE } = require('../../utils/recorder.js');

/** 起音时长（拍）与预备拍长度（一小节），语义同网页版 transport：起音→停 300ms→一小节预备拍→开始评分 */
const CUE_BEATS = 1;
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
            this.beatsPerMeasure = this.plan.beatsPerMeasure;
            this.measureCount = this.plan.measureCount;
            this.firstPitch = this.plan.firstPitch;
            songTitle = model.title;
        } else {
            const song = SONGS.find((s) => s.id === songId) || SONGS[0];
            this.imported = false;
            this.song = song;
            this.songId = song.id;
            this.plan = buildPlan(song, role);
            this.beatsPerMeasure = song.beatsPerMeasure;
            this.measureCount = song.measureCount;
            this.firstPitch = firstPitchOf(song, role);
            songTitle = song.title;
        }
        this.role = role;
        this.engine = createAudioEngine();
        this.analyzer = new WindowedPitchAnalyzer(REQUEST_SAMPLE_RATE);
        this.recorder = null; // 懒创建：仅在用户点击「开始练唱」后初始化
        this.attempt = 0;
        this.comparison = null;
        this.recordAnchor = null;
        this.planStartClock = null;
        this.timer = null;

        const practiceText = branding.practice || {};
        // 录音与音频播放是两个独立能力，缺失哪项就如实说明哪项
        const notices = [];
        if (!micSupported) notices.push(practiceText.micUnsupported || '');
        if (!this.engine.available) notices.push(practiceText.audioUnsupported || '');
        const notice = notices.filter(Boolean).join(' ');

        this.setData({
            branding,
            songTitle,
            roleName: (roleText && roleText.name) || role,
            scoreRows: buildScoreRows(this.plan),
            measureCount: this.measureCount,
            countinBeats: Array.from({ length: this.beatsPerMeasure }, (v, k) => k + 1),
            audioAvailable: this.engine.available,
            micSupported,
            demoMode: !micSupported,
            notice,
            phaseText: '',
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
            if (this.engine.available !== this.data.audioAvailable) {
                this.setData({ audioAvailable: this.engine.available });
            }
        }
    },

    releaseResources(isHide) {
        if (this.timer) { clearInterval(this.timer); this.timer = null; }
        if (this.recorder) this.recorder.stop();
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
            });
        }
    },

    handleCue() {
        if (!this.engine.available || this.data.phase === 'leadin' || this.data.phase === 'practicing') return;
        this.engine.playTone(this.firstPitch, 1.2);
    },

    async handleStart() {
        if (this.data.phase === 'leadin' || this.data.phase === 'practicing') return;
        const text = this.data.branding.practice || {};
        if (this.data.demoMode || !this.data.micSupported) {
            // 无录音能力：只走时间线与谱面跟随，不采集、不评分、不产出成绩
            this.beginAttempt({ demo: true });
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
                this.beginAttempt({ demo: true });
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
        this.beginAttempt();
    },

    beginAttempt(options) {
        const demo = !!(options && options.demo);
        this.demo = demo;
        this.attempt += 1;
        this.analyzer = new WindowedPitchAnalyzer(REQUEST_SAMPLE_RATE);
        this.comparison = demo ? null : new PracticeComparison(
            this.plan, this.songId, this.attempt, REQUEST_SAMPLE_RATE,
            { seconds: 0, calibrated: false },
        );
        const beatSeconds = 60 / this.plan.tempos[0].bpm;
        const cueSeconds = CUE_BEATS * beatSeconds;
        const countInSeconds = this.beatsPerMeasure * beatSeconds;
        const t0 = this.engine.now() + 0.05;
        this.planStartClock = t0 + cueSeconds + CUE_GAP_SECONDS + countInSeconds;
        // 调度起音与预备拍（音频时钟调度，不用消息到达时间推测拍位）
        if (this.engine.available) {
            this.engine.playTone(this.firstPitch, cueSeconds, t0);
            for (let k = 0; k < this.beatsPerMeasure; k++) {
                this.engine.playClick(t0 + cueSeconds + CUE_GAP_SECONDS + k * beatSeconds, k === 0);
            }
        }
        if (this.recorder) this.recorder.start();
        this.recordAnchor = this.engine.now();
        this.setData({ phase: 'leadin', statusText: '', statusKind: 'neutral', progress: 0 });
        this.timer = setInterval(() => this.tick(), 100);
    },

    tick() {
        const seconds = this.engine.now() - this.planStartClock;
        if (seconds < 0) {
            const beatSeconds = 60 / this.plan.tempos[0].bpm;
            const lead = Math.ceil(-seconds / beatSeconds);
            this.setData({ leadinBeat: Math.min(this.beatsPerMeasure, Math.max(1, lead)), phase: 'leadin' });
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
        this.setData({ phase: 'denied', phaseText: this.data.branding.practice.micDenied });
        if (this.timer) { clearInterval(this.timer); this.timer = null; }
    },

    handleInterruption() {
        // 系统音频中断：停止本次尝试，保留看谱与起音功能
        if (this.recorder) this.recorder.stop();
        if (this.timer) { clearInterval(this.timer); this.timer = null; }
        this.setData({ phase: 'ready', phaseText: '', statusText: '', statusKind: 'neutral' });
    },

    handleStop() {
        if (this.data.phase !== 'leadin' && this.data.phase !== 'practicing') return;
        this.finishAttempt();
    },

    finishAttempt() {
        if (this.timer) { clearInterval(this.timer); this.timer = null; }
        if (this.recorder) this.recorder.stop();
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
