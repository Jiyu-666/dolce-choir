const app = getApp();

Page({
    data: {
        text: null,
    },

    onLoad() {
        const text = app.globalData.branding.home;
        this.setData({ text });
        if (typeof wx.setNavigationBarTitle === 'function') wx.setNavigationBarTitle({ title: text.title });
    },

    handleStart() {
        wx.navigateTo({ url: '/pages/select/select' });
    },

    handleImport() {
        wx.navigateTo({ url: '/pages/import/import' });
    },

    handleOmr() {
        wx.navigateTo({ url: '/pages/omr/omr' });
    },

    handleAbout() {
        wx.navigateTo({ url: '/pages/about/about' });
    },
});
