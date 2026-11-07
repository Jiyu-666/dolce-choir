const app = getApp();

Page({
    data: {
        branding: null,
        songTitle: '',
        roleName: '',
        hasResult: false,
        coveragePercent: 0,
        accuracyPercent: null,
        showConclusion: false,
        problemMeasures: [],
        rhythmEstimated: false,
        songId: '',
        role: '',
    },

    onLoad() {
        const branding = app.globalData.branding;
        const last = app.globalData.lastPractice;
        app.globalData.lastPractice = null; // 成绩仅当前会话，读取后即从全局清除
        if (!last || !last.result) {
            this.setData({ branding, hasResult: false });
            return;
        }
        const r = last.result;
        this.setData({
            branding,
            hasResult: true,
            songTitle: last.songTitle,
            roleName: last.roleName,
            songId: last.songId,
            role: last.role,
            coveragePercent: Math.round(r.coverage * 100),
            accuracyPercent: r.pitchAccuracy === null ? null : Math.round(r.pitchAccuracy * 100),
            showConclusion: r.pitchConclusion !== null,
            problemMeasures: r.problemMeasures,
            rhythmEstimated: r.rhythm.estimated,
        });
    },

    handleRetry() {
        wx.redirectTo({
            url: '/pages/practice/practice?songId=' + this.data.songId + '&role=' + this.data.role,
        });
    },

    handleBack() {
        wx.redirectTo({ url: '/pages/select/select' });
    },
});
