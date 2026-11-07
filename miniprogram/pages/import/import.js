const app = getApp();
const { songFromMusicXml } = require('../../utils/songmodel.js');
const { putSong } = require('../../utils/songstore.js');

Page({
    data: {
        branding: null,
        busy: false,
        stageText: '',
        errorText: '',
        unsupported: false,
    },

    onLoad() {
        const branding = app.globalData.branding || {};
        this.setData({
            branding,
            unsupported: typeof wx.chooseMessageFile !== 'function'
                || typeof wx.getFileSystemManager !== 'function',
        });
        try { wx.setNavigationBarTitle({ title: (branding.importPage || {}).title || '导入谱子' }); } catch (err) { /* 忽略 */ }
    },

    handleChoose() {
        const text = this.data.branding.importPage || {};
        if (this.data.busy) return;
        if (this.data.unsupported) {
            this.setData({ errorText: text.unsupported || '' });
            return;
        }
        this.setData({ busy: true, errorText: '', stageText: text.reading || '' });
        wx.chooseMessageFile({
            count: 1,
            type: 'file',
            extension: ['musicxml', 'xml', 'mxl'],
            success: (res) => {
                const file = res.tempFiles && res.tempFiles[0];
                if (!file) {
                    this.setData({ busy: false, stageText: '', errorText: text.noFile || '' });
                    return;
                }
                if (/\.mxl$/i.test(file.name || '')) {
                    this.setData({ busy: false, stageText: '', errorText: text.mxlBlocked || '' });
                    return;
                }
                this.readAndParse(file);
            },
            fail: () => {
                this.setData({ busy: false, stageText: '', errorText: '' }); // 用户取消不视为错误
            },
        });
    },

    readAndParse(file) {
        const text = this.data.branding.importPage || {};
        let xml;
        try {
            xml = wx.getFileSystemManager().readFileSync(file.path, 'utf8');
        } catch (err) {
            this.setData({ busy: false, stageText: '', errorText: (text.fileFailed || '') + '：' + (err.errMsg || err.message || err) });
            return;
        }
        this.setData({ stageText: text.parsing || '' });
        let model;
        try {
            model = songFromMusicXml(xml, { fallbackTitle: (file.name || '').replace(/\.(musicxml|xml)$/i, ''), source: 'musicxml' });
        } catch (err) {
            // loadScoreDoc 的错误信息包含具体阶段（XML 结构/声部/拍号等），原样展示
            this.setData({ busy: false, stageText: '', errorText: (text.parseFailed || '') + '：' + (err.message || err) });
            return;
        }
        try {
            putSong(model);
        } catch (err) {
            this.setData({ busy: false, stageText: '', errorText: (text.fileFailed || '') + '：' + (err.message || err) });
            return;
        }
        this.setData({ busy: false, stageText: text.ok || '' });
        wx.redirectTo({ url: '/pages/mapping/mapping?id=' + model.id });
    },
});
