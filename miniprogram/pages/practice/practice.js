const app = getApp();
const { SONGS } = require('../../data/songs.js');
const { buildPlan, midiToJianpu, firstPitchOf } = require('../../utils/plan.js');
const { WindowedPitchAnalyzer } = require('../../utils/pitch.js');
const { liveComparison, PracticeComparison } = require('../../utils/comparison.js');
const { createAudioEngine } = require('../../utils/audio.js');
const { createPcmRecorder, ensureRecordPermission, REQUEST_SAMPLE_RATE } = require('../../utils/recorder.js');

/** 起音时长（拍）与预备拍长度（一小节），语义同网页版 transport：起音→停 300ms→一小节预备拍→开始评分 */
const CUE_BEATS = 1;
const CUE_GAP_SECONDS = 0.3;

function buildScoreRows(plan, beatsPerMeasure) {
    const measures = [];
    for (const note of plan.notes) {
        const jianpu = midiToJianpu(note.pitch);
        const item = {
            key: note.key,
            digit: jianpu.digit,
            dotsAbove: Math.max(0, jianpu.octave),
            dotsBelow: Math.max(0, -jianpu.octave),
            dashes: note.beats > 1 ? note.beats - 1 : 0,
        };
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
        phase: 'ready', // ready | leadin | practicing | finished | denied
        phaseText: '',
        currentNoteKey: '',
        statusText: '',
        statusKind: '', // correct | off | neutral
        centsOffset: 50, // 0..100，50 居中
        progress: 0,
        leadinBeat: 0,
        countinBeats: [1, 2, 3, 4],
        audioAvailable: true,
        measureCount: 0,
    },

    onLoad(options) {
        const branding = app.globalData.branding;
        const song = SONGS.find((s) => s.id === options.songId) || SONGS[0];
        const role = options.role || 'S';
        this.song = song;
        this.role = role;
        this.plan = buildPlan(song, role);
        this.beatsPerMeasure = song.beatsPerMeasure;
        this.engine = createAudioEngine();
        this.analyzer = new WindowedPitchAnalyzer(REQUEST_SAMPLE_RATE);
        this.recorder = createPcmRecorder({
            onBlock: (block, firstFrame) => this.handleBlock(block, firstFrame),
            onError: () => this.handleMicFailure(),
            onInterruption: () => this.handleInterruption(),
        });
        this.attempt = 0;
        this.comparison = null;
        this.recordAnchor = null;
        this.planStartClock = null;
        this.timer = null;
        const roleText = (branding.select.parts.find((p) => p.id === role) || {}).name || role;
        this.setData({
            branding,
            songTitle: song.title,
            roleName: roleText,
            scoreRows: buildScoreRows(this.plan, song.beatsPerMeasure),
            measureCount: song.measureCount,
            countinBeats: Array.from({ length: song.beatsPerMeasure }, (v, k) => k + 1),
            audioAvailable: this.engine.available,
            phaseText: '',
        });
        wx.setNavigationBarTitle({ title: song.title + ' · ' + roleText });
    },

    onUnload() { this.releaseResources(); },
    onHide() { this.releaseResources(); },

    releaseResources() {
        if (this.timer) { clearInterval(this.timer); this.timer = null; }
        if (this.recorder) this.recorder.stop();
        if (this.engine) this.engine.close();
        // 成绩仅保留当前会话：离开练唱页即丢弃分析证据
        this.comparison = null;
    },

    handleCue() {
        if (!this.engine.available || this.data.phase === 'leadin' || this.data.phase === 'practicing') return;
        this.engine.playTone(firstPitchOf(this.song, this.role), 1.2);
    },

    async handleStart() {
        if (this.data.phase === 'leadin' || this.data.phase === 'practicing') return;
        try {
            await ensureRecordPermission();
        } catch (err) {
            this.setData({ phase: 'denied', phaseText: this.data.branding.practice.micDenied });
            wx.openSetting(); // 引导到设置页开启录音权限
            return;
        }
        this.beginAttempt();
    },

    beginAttempt() {
        this.attempt += 1;
        this.analyzer = new WindowedPitchAnalyzer(REQUEST_SAMPLE_RATE);
        this.comparison = new PracticeComparison(
            this.plan, this.song.id, this.attempt, REQUEST_SAMPLE_RATE,
            { seconds: 0, calibrated: false },
        );
        const beatSeconds = 60 / this.plan.tempos[0].bpm;
        const cueSeconds = CUE_BEATS * beatSeconds;
        const countInSeconds = this.beatsPerMeasure * beatSeconds;
        const t0 = this.engine.now() + 0.05;
        this.planStartClock = t0 + cueSeconds + CUE_GAP_SECONDS + countInSeconds;
        // 调度起音与预备拍（音频时钟调度，不用消息到达时间推测拍位）
        if (this.engine.available) {
            this.engine.playTone(firstPitchOf(this.song, this.role), cueSeconds, t0);
            for (let k = 0; k < this.beatsPerMeasure; k++) {
                this.engine.playClick(t0 + cueSeconds + CUE_GAP_SECONDS + k * beatSeconds, k === 0);
            }
        }
        this.recorder.start();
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
        if (this.data.phase !== 'practicing') this.setData({ phase: 'practicing' });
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
        this.recorder.stop();
        const result = this.comparison ? this.comparison.result() : null;
        this.comparison = null;
        app.globalData.lastPractice = {
            result,
            songTitle: this.data.songTitle,
            roleName: this.data.roleName,
            songId: this.song.id,
            role: this.role,
            attempt: this.attempt,
        };
        wx.redirectTo({ url: '/pages/result/result' });
    },
});
