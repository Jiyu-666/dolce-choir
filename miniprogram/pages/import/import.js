const app = getApp();
const { songFromMusicXml, confirmMapping } = require('../../utils/songmodel.js');
const { putSong } = require('../../utils/songstore.js');
const { unpackChoirProject } = require('../../vendor/performance.js');
const { extractImages } = require('../../utils/pdfimage.js');

/** PDF 提取的护栏：避免大文件在手机上把内存打爆（超出只取前 N 张并提示）。 */
const PDF_MAX_FILE_BYTES = 50 * 1024 * 1024;
const PDF_MAX_PAGES = 30;
const PDF_MAX_IMAGE_BYTES = 20 * 1024 * 1024;

Page({
    data: {
        branding: null,
        busy: false,
        stageText: '',
        errorText: '',
        unsupported: false,
        // 扫描版 PDF 提取出的页图列表（多页时供用户选择）
        pdfPages: [],
        pdfTruncated: false,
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
            extension: ['musicxml', 'xml', 'mxl', 'dolcechoir', 'pdf'],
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
                if (/\.pdf$/i.test(file.name || '')) {
                    this.readAndExtractPdf(file);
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
     * 扫描版 PDF：提取每页内嵌的位图，交识谱页识别 + 人工校对。
     * 矢量谱面 / 加密 / 不支持的压缩格式一律如实报错，不落库、不跳转。
     */
    readAndExtractPdf(file) {
        const text = this.data.branding.importPage || {};
        if (file.size && file.size > PDF_MAX_FILE_BYTES) {
            this.setData({ busy: false, stageText: '', errorText: text.pdfFileTooLarge || '' });
            return;
        }
        let bytes;
        try {
            bytes = wx.getFileSystemManager().readFileSync(file.path); // 不传 encoding：返回 ArrayBuffer
        } catch (err) {
            this.setData({ busy: false, stageText: '', errorText: (text.fileFailed || '') + '：' + (err.errMsg || err.message || err) });
            return;
        }
        this.setData({ stageText: text.pdfParsing || '', errorText: '', pdfPages: [] });
        let out;
        try {
            out = extractImages(new Uint8Array(bytes));
        } catch (err) {
            const map = {
                PDF_ENCRYPTED: text.pdfEncrypted || '',
                PDF_NOT_PDF: text.pdfNotPdf || '',
                PDF_NO_IMAGE: text.pdfNoImage || '',
            };
            const message = map[err && err.code]
                || (text.pdfUnsupported || '') + (err && err.message ? '：' + err.message : '：' + String(err));
            this.setData({ busy: false, stageText: '', errorText: message });
            return;
        }
        const title = (file.name || '').replace(/\.pdf$/i, '') || 'PDF 识谱导入曲';
        this.pdfImages = out.images;
        this.pdfTitle = title;
        if (out.images.length === 1) {
            this.openPdfPage(0);
            return;
        }
        // 多页：列出页图让用户挑（列表编号为文件内图片顺序，绝大多数扫描 PDF 即页序）
        const pages = out.images.slice(0, PDF_MAX_PAGES).map((img, i) => ({
            index: i,
            w: img.width,
            h: img.height,
            kind: img.kind === 'jpeg' ? 'JPEG' : 'PNG',
        }));
        this.setData({
            busy: false,
            stageText: '',
            pdfPages: pages,
            pdfTruncated: out.images.length > PDF_MAX_PAGES,
            errorText: out.skipped.length ? (text.pdfSkippedPrefix || '') + out.skipped.length + (text.pdfSkippedSuffix || '') : '',
        });
    },

    /** 把选中的页图写到用户目录并进入识谱校对页。 */
    openPdfPage(index) {
        const text = this.data.branding.importPage || {};
        const img = this.pdfImages && this.pdfImages[index];
        if (!img) return;
        if (img.bytes.length > PDF_MAX_IMAGE_BYTES) {
            this.setData({ busy: false, stageText: '', errorText: text.pdfImageTooLarge || '' });
            return;
        }
        const ext = img.kind === 'jpeg' ? 'jpg' : 'png';
        const path = wx.env.USER_DATA_PATH + '/pdf-page-' + Date.now() + '-' + index + '.' + ext;
        try {
            // slice() 复制出独立的 ArrayBuffer，避免持有整份 PDF 字节
            wx.getFileSystemManager().writeFileSync(path, img.bytes.slice().buffer, 'binary');
        } catch (err) {
            this.setData({ busy: false, stageText: '', errorText: (text.fileFailed || '') + '：' + (err.errMsg || err.message || err) });
            return;
        }
        const title = encodeURIComponent(this.pdfTitle || '');
        this.pdfImages = null;
        this.setData({ busy: false, stageText: '', pdfPages: [], pdfTruncated: false });
        wx.redirectTo({
            url: '/pages/omr/omr?imagePath=' + encodeURIComponent(path) + '&title=' + title,
        });
    },

    handlePdfPageTap(e) {
        if (this.data.busy) return;
        this.openPdfPage(Number(e.currentTarget.dataset.index));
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
                wx.redirectTo({ url: '/pages/select/select?songId=' + stored.id });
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
