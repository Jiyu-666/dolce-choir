const app = getApp();
const { SONGS } = require('../../data/songs.js');
const { listSongs } = require('../../utils/songstore.js');

Page({
    data: {
        branding: null,
        songs: [],
        importedSongs: [],
        parts: [],
        selectedSongId: '',
        selectedPartId: '',
    },

    onLoad(options) {
        const branding = app.globalData.branding;
        const first = SONGS[0];
        this.requestedSongId = options && options.songId;
        this.setData({
            branding,
            songs: SONGS,
            parts: branding.select.parts,
            selectedSongId: first ? first.id : '',
            selectedPartId: branding.select.parts[0] ? branding.select.parts[0].id : '',
        });
    },

    onShow() {
        // 导入/确认声部后返回时刷新导入曲列表
        let imported = [];
        try { imported = listSongs(); } catch (err) { imported = []; }
        const requestedId = this.requestedSongId;
        this.requestedSongId = undefined;
        this.setData({
            importedSongs: imported.map((m) => ({
                id: m.id,
                title: m.title,
                subtitle: (m.meta.measureCount || '?') + ' 小节 · ' + m.meta.bpmDefault + ' BPM'
                    + (m.meta.bpmAssumed ? '（假定）' : ''),
                pending: !m.mapping,
            })),
            selectedSongId: imported.some((model) => model.id === requestedId)
                ? requestedId : this.data.selectedSongId,
        });
    },

    handleSongTap(event) {
        this.setData({ selectedSongId: event.currentTarget.dataset.id });
    },

    handlePartTap(event) {
        this.setData({ selectedPartId: event.currentTarget.dataset.id });
    },

    handleImport() {
        wx.navigateTo({ url: '/pages/import/import' });
    },

    handleOmr() {
        wx.navigateTo({ url: '/pages/omr/omr' });
    },

    /** 混排总谱需要四声部齐备；导入曲未确认声部时先去映射页。 */
    handleScore() {
        const { selectedSongId, importedSongs } = this.data;
        if (!selectedSongId) return;
        const imported = importedSongs.find((s) => s.id === selectedSongId);
        if (imported && imported.pending) {
            wx.navigateTo({ url: '/pages/mapping/mapping?id=' + selectedSongId });
            return;
        }
        wx.navigateTo({ url: '/pages/scoreview/scoreview?songId=' + selectedSongId });
    },

    handleStart() {
        const { selectedSongId, selectedPartId, importedSongs } = this.data;
        if (!selectedSongId || !selectedPartId) return;
        const imported = importedSongs.find((s) => s.id === selectedSongId);
        if (imported && imported.pending) {
            // 未确认声部：先去映射页
            wx.navigateTo({ url: '/pages/mapping/mapping?id=' + selectedSongId });
            return;
        }
        wx.navigateTo({
            url: '/pages/practice/practice?songId=' + selectedSongId + '&role=' + selectedPartId,
        });
    },
});
