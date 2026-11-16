const app = getApp();
const { songFromMusicXml, confirmMapping } = require('../../utils/songmodel.js');
const { putSong } = require('../../utils/songstore.js');
const { unpackChoirProject } = require('../../vendor/performance.js');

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
            extension: ['musicxml', 'xml', 'mxl', 'dolcechoir'],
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
                if (/\.dolcechoir$/i.test(file.name || '')) {
                    this.readAndUnpackProject(file);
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

    /**
     * 网页端导出的 .dolcechoir 合唱工程（zip：manifest.json + source.musicxml）。
     * 解包校验全部走 vendor unpackChoirProject（与网页端同一实现，含 revision 指纹
     * 与映射投影校验）；映射已确认的工程直接进选曲，未确认的仍走声部映射页。
     */
    readAndUnpackProject(file) {
        const text = this.data.branding.importPage || {};
        const fs = wx.getFileSystemManager();
        let bytes;
        try {
            bytes = fs.readFileSync(file.path); // 不传 encoding：返回 ArrayBuffer
        } catch (err) {
            this.setData({ busy: false, stageText: '', errorText: (text.fileFailed || '') + '：' + (err.errMsg || err.message || err) });
            return;
        }
        this.setData({ stageText: text.projectParsing || text.parsing || '' });
        unpackChoirProject(new Uint8Array(bytes)).then((project) => {
            let model;
            try {
                model = songFromMusicXml(project.sourceXml, {
                    fallbackTitle: (file.name || '').replace(/\.dolcechoir$/i, ''),
                    source: 'dolcechoir',
                });
            } catch (err) {
                this.setData({ busy: false, stageText: '', errorText: (text.parseFailed || '') + '：' + (err.message || err) });
                return;
            }
            const confirmed = project.mapping && project.mapping.bindings
                && project.mapping.bindings.every((b) => b.confirmed);
            let stored = model;
            if (confirmed) {
                // unpack 已校验 mapping.revision === sha256(sourceXml)，与模型 revision 同源；
                // 这里仍走 confirmMapping 的同一份绑定校验，不绕过
                try {
                    stored = confirmMapping(model, project.mapping.bindings);
                } catch (err) {
                    this.setData({ busy: false, stageText: '', errorText: (text.projectFailed || '') + '：' + (err.message || err) });
                    return;
                }
            }
            try {
                putSong(stored);
            } catch (err) {
                this.setData({ busy: false, stageText: '', errorText: (text.fileFailed || '') + '：' + (err.message || err) });
                return;
            }
            if (confirmed) {
                this.setData({ busy: false, stageText: text.okConfirmed || text.ok || '' });
                wx.redirectTo({ url: '/pages/select/select?imported=1' });
            } else {
                // 网页端保存的未确认工程：解包成功，但声部分配仍需在本机确认
                this.setData({ busy: false, stageText: text.ok || '' });
                wx.redirectTo({ url: '/pages/mapping/mapping?id=' + model.id });
            }
        }, (err) => {
            // unpackChoirProject 的错误（坏 zip / 清单缺失 / revision 过期 / 映射无效）原样展示
            this.setData({ busy: false, stageText: '', errorText: (text.projectFailed || '') + '：' + (err.message || err) });
        });
    },
});
