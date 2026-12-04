const app = getApp();
const { SONGS } = require('../../data/songs.js');
const { listSongs } = require('../../utils/songstore.js');

const DEFAULT_SELECT_ZH = {
    title: '选择曲目与声部',
    songSection: '曲目',
    importedSection: '导入的曲目',
    partSection: '声部',
    startPractice: '进入练唱',
    pendingMapping: '待确认声部',
    ambiguityBadge: '待校对歧义',
    ambiguityBlocked: '这首谱面仍有未解决的识谱或分部歧义，请先完成校对确认，暂不能打开总谱或进入练唱。',
    importEntry: '导入谱子（MusicXML）',
    omrEntry: '拍照 / 选图识谱',
    scoreEntry: '看四声部混排谱面',
    measureUnit: '小节',
    assumedSuffix: '（假定）',
    pianoBadge: '含钢琴伴奏',
    draftBadge: '草稿',
    reviewParts: '核对声部',
    parts: [
        { id: 'S', name: '女高音 S', hint: '旋律最高声部' },
        { id: 'A', name: '女低音 A', hint: '女声内声部' },
        { id: 'T', name: '男高音 T', hint: '男声内声部' },
        { id: 'B', name: '男低音 B', hint: '最低声部' },
    ],
};

const DEFAULT_SELECT_EN = {
    title: 'Select Song & Part',
    songSection: 'Songs',
    importedSection: 'Imported Scores',
    partSection: 'Voice Part',
    startPractice: 'Start Practice',
    pendingMapping: 'Confirm Parts',
    ambiguityBadge: 'Needs Review',
    ambiguityBlocked: 'This score still has unresolved OMR or voice-assignment ambiguities. Resolve them before viewing or practicing.',
    importEntry: 'Import Score (MusicXML)',
    omrEntry: 'Scan / Photo OMR',
    scoreEntry: 'View Full SATB Score',
    measureUnit: 'measures',
    assumedSuffix: ' (assumed)',
    pianoBadge: 'Piano accompaniment',
    draftBadge: 'Draft',
    reviewParts: 'Review parts',
    parts: [
        { id: 'S', name: 'Soprano S', hint: 'Highest melody part' },
        { id: 'A', name: 'Alto A', hint: 'Lower treble part' },
        { id: 'T', name: 'Tenor T', hint: 'Upper bass/tenor part' },
        { id: 'B', name: 'Bass B', hint: 'Lowest part' },
    ],
};

function isEnglishLocale() {
    try {
        const info = typeof wx.getAppBaseInfo === 'function' ? wx.getAppBaseInfo() : null;
        return !!(info && /^en(?:$|[-_])/i.test(info.language || ''));
    } catch (err) {
        return false;
    }
}

function resolveSelectBranding() {
    const raw = (app && app.globalData && app.globalData.branding) || {};
    const en = isEnglishLocale();
    const rawSelect = raw.select || {};
    const rawEnSelect = (raw.en && raw.en.select) || {};
    const select = {};
    for (const k of Object.keys(DEFAULT_SELECT_ZH)) {
        if (k === 'parts') continue;
        if (en) {
            if (rawEnSelect[k]) select[k] = rawEnSelect[k];
            else if (rawSelect[k] && rawSelect[k] !== DEFAULT_SELECT_ZH[k]) select[k] = rawSelect[k];
            else select[k] = DEFAULT_SELECT_EN[k];
        } else {
            select[k] = rawSelect[k] || DEFAULT_SELECT_ZH[k];
        }
    }
    if (en) {
        select.parts = rawEnSelect.parts || DEFAULT_SELECT_EN.parts;
    } else {
        select.parts = rawSelect.parts || DEFAULT_SELECT_ZH.parts;
    }
    return { ...raw, select };
}

Page({
    data: {
        branding: null,
        songs: [],
        importedSongs: [],
        parts: [],
        selectedSongId: '',
        selectedPartId: '',
        notice: '',
    },

    onLoad(options) {
        const branding = resolveSelectBranding();
        const first = SONGS[0];
        const parts = (branding.select && branding.select.parts) || [];
        this.requestedSongId = options && options.songId;
        this.setData({
            branding,
            songs: isEnglishLocale() ? SONGS.map((song) => ({
                ...song, title: song.titleEn || song.title, subtitle: song.subtitleEn || song.subtitle,
            })) : SONGS,
            parts,
            selectedSongId: first ? first.id : '',
            selectedPartId: parts[0] ? parts[0].id : '',
            notice: '',
        });
        try {
            wx.setNavigationBarTitle({ title: branding.select.title });
        } catch (err) {
            /* 部分宿主不支持动态标题 */
        }
    },

    onShow() {
        // 导入/确认声部后返回时刷新导入曲列表
        const branding = this.data.branding || resolveSelectBranding();
        const selectText = branding.select || DEFAULT_SELECT_ZH;
        let imported = [];
        try { imported = listSongs(); } catch (err) { imported = []; }
        const requestedId = this.requestedSongId;
        this.requestedSongId = undefined;
        this.setData({
            importedSongs: imported.map((m) => {
                const meta = m.meta || {};
                const ambiguous = Boolean(m.hasAmbiguity || meta.hasAmbiguity);
                const stale = Boolean(
                    m.revision && m.mapping && m.mapping.revision && m.mapping.revision !== m.revision,
                );
                const bindings = m.mapping && Array.isArray(m.mapping.bindings) ? m.mapping.bindings : null;
                const unconfirmed = Boolean(
                    m.mapping
                    && (!bindings
                        || (bindings.length > 0 && bindings.some((b) => !b || b.confirmed !== true))
                        || (m.revision && bindings.length !== 4)),
                );
                const pending = !m.mapping || stale || unconfirmed;
                const cloudDraft = meta.reviewStatus === 'draft';
                const isDraft = cloudDraft && !!m.mapping && !stale;
                const bpmText = meta.bpmDefault !== undefined ? meta.bpmDefault : 90;
                return {
                    id: m.id,
                    title: m.title,
                    subtitle: (meta.measureCount || '?') + ' ' + selectText.measureUnit + ' · ' + bpmText + ' BPM'
                        + (meta.bpmAssumed ? selectText.assumedSuffix : ''),
                    pending,
                    ambiguous,
                    cloudDraft,
                    isDraft,
                };
            }),
            selectedSongId: imported.some((model) => model.id === requestedId)
                ? requestedId : this.data.selectedSongId,
            notice: '',
        });
    },

    handleSongTap(event) {
        this.setData({ selectedSongId: event.currentTarget.dataset.id, notice: '' });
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

    handleReviewParts(event) {
        wx.navigateTo({ url: '/pages/mapping/mapping?id=' + encodeURIComponent(event.currentTarget.dataset.id) });
    },

    /** 混排总谱需要四声部齐备；存在歧义禁止放行；未确认声部先去映射页。 */
    handleScore() {
        const { selectedSongId, importedSongs } = this.data;
        if (!selectedSongId) return;
        const imported = importedSongs.find((s) => s.id === selectedSongId);
        if (imported && imported.ambiguous && !imported.cloudDraft) {
            const selectText = (this.data.branding && this.data.branding.select) || DEFAULT_SELECT_ZH;
            this.setData({ notice: selectText.ambiguityBlocked });
            return;
        }
        if (imported && (imported.pending || imported.cloudDraft) && !imported.isDraft) {
            wx.navigateTo({ url: '/pages/mapping/mapping?id=' + selectedSongId });
            return;
        }
        wx.navigateTo({ url: '/pages/scoreview/scoreview?songId=' + selectedSongId + (imported?.isDraft ? '&draft=1' : '') });
    },

    handleStart() {
        const { selectedSongId, selectedPartId, importedSongs } = this.data;
        if (!selectedSongId || !selectedPartId) return;
        const imported = importedSongs.find((s) => s.id === selectedSongId);
        if (imported && imported.ambiguous && !imported.cloudDraft) {
            const selectText = (this.data.branding && this.data.branding.select) || DEFAULT_SELECT_ZH;
            this.setData({ notice: selectText.ambiguityBlocked });
            return;
        }
        if (imported && (imported.pending || imported.cloudDraft) && !imported.isDraft) {
            // 未确认声部：先去映射页
            wx.navigateTo({ url: '/pages/mapping/mapping?id=' + selectedSongId });
            return;
        }
        wx.navigateTo({
            url: '/pages/practice/practice?songId=' + selectedSongId + '&role=' + selectedPartId
                + (imported?.isDraft ? '&draft=1' : ''),
        });
    },
});
