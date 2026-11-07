const app = getApp();
const { SONGS } = require('../../data/songs.js');

Page({
    data: {
        branding: null,
        songs: [],
        parts: [],
        selectedSongId: '',
        selectedPartId: '',
    },

    onLoad() {
        const branding = app.globalData.branding;
        const first = SONGS[0];
        this.setData({
            branding,
            songs: SONGS,
            parts: branding.select.parts,
            selectedSongId: first ? first.id : '',
            selectedPartId: branding.select.parts[0] ? branding.select.parts[0].id : '',
        });
    },

    handleSongTap(event) {
        this.setData({ selectedSongId: event.currentTarget.dataset.id });
    },

    handlePartTap(event) {
        this.setData({ selectedPartId: event.currentTarget.dataset.id });
    },

    handleStart() {
        const { selectedSongId, selectedPartId } = this.data;
        if (!selectedSongId || !selectedPartId) return;
        wx.navigateTo({
            url: '/pages/practice/practice?songId=' + selectedSongId + '&role=' + selectedPartId,
        });
    },
});
