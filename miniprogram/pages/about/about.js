const app = getApp();

Page({
    data: {
        branding: null,
    },

    onLoad() {
        this.setData({ branding: app.globalData.branding });
    },
});
