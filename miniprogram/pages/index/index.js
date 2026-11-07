const app = getApp();

Page({
    data: {
        branding: null,
    },

    onLoad() {
        this.setData({ branding: app.globalData.branding });
    },

    handleStart() {
        wx.navigateTo({ url: '/pages/select/select' });
    },

    handleAbout() {
        wx.navigateTo({ url: '/pages/about/about' });
    },
});
