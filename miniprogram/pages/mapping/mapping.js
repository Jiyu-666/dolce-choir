const app = getApp();
const { loadScoreDoc } = require('../../vendor/score.js');
const { projectChoir, ROLES, midiPitch, topNote } = require('../../vendor/performance.js');
const { suggestBindings } = require('../../utils/mapping-suggest.js');
const { confirmMapping } = require('../../utils/songmodel.js');
const { getSong, putSong } = require('../../utils/songstore.js');

const ALTER_TEXT = { 1: '#', '-1': 'b', 2: '##', '-2': 'bb' };

/** lane → 人类可读标签：part 名 · 谱表 · 声部 · 首音 */
function laneLabel(doc, lane) {
    const song = doc.songs[0];
    const part = song.parts.find((p) => p.id === lane.partId);
    const partName = (part && (part.name || part.id)) || lane.partId;
    let firstNote = '';
    outer:
    for (const m of (part ? part.measures : [])) {
        for (const e of m.elements) {
            if (e.kind === 'chord' && e.staff === lane.staff && e.voice === lane.voice && !e.rest) {
                const top = topNote(e);
                if (top && top.pitch) {
                    const p = top.pitch;
                    firstNote = ' · 首音 ' + p.step + (ALTER_TEXT[p.alter] || '') + p.octave;
                }
                break outer;
            }
        }
    }
    return partName + ' · 谱表' + lane.staff + ' · 声部' + lane.voice + firstNote;
}

function sameLane(a, b) {
    return a && b && a.partId === b.partId && a.staff === b.staff && a.voice === b.voice;
}

Page({
    data: {
        branding: null,
        songTitle: '',
        rows: [], // [{role, roleName, laneKey, laneLabel, reason}]
        errorText: '',
        warnText: '',
        hasUnison: false,
        unisonAllowed: false,
        canConfirm: false,
    },

    onLoad(options) {
        // 渲染数据必须最先落地：applyRows/refreshState 都会读 branding，
        // 晚一步落地会在导入谱真实链路里整页白屏（M-A5 端到端联调实测缺陷）。
        const branding = app.globalData.branding || {};
        this.setData({ branding });
        const model = getSong(options && options.id);
        if (!model) {
            this.setData({ errorText: '曲目不存在或已被删除' });
            return;
        }
        this.model = model;
        this.doc = loadScoreDoc(model.xml);
        this.lanes = model.lanes && model.lanes.length ? model.lanes : [];
        const { suggestions } = suggestBindings(this.doc);
        this.setData({ songTitle: model.title });
        this.applyRows(suggestions);
        try { wx.setNavigationBarTitle({ title: model.title }); } catch (err) { /* 忽略 */ }
    },

    applyRows(suggestions) {
        const parts = (((this.data.branding || {}).select || {}).parts) || [];
        const rows = suggestions.map((s) => {
            const partText = parts.find((p) => p.id === s.role);
            return {
                role: s.role,
                roleName: (partText && partText.name) || s.role,
                lane: s.lane,
                laneKey: s.lane ? this.laneKey(s.lane) : '',
                laneLabel: s.lane ? laneLabel(this.doc, s.lane) : '',
                reason: s.reason,
            };
        });
        this.setData({ rows });
        this.refreshState();
    },

    laneKey(lane) {
        return lane.partId + '|' + lane.staff + '|' + lane.voice;
    },

    refreshState() {
        const rows = this.data.rows;
        const allSet = rows.every((r) => r.lane);
        let hasUnison = false;
        for (let i = 0; i < rows.length; i++) {
            for (let j = i + 1; j < rows.length; j++) {
                if (sameLane(rows[i].lane, rows[j].lane)) hasUnison = true;
            }
        }
        const text = ((this.data.branding || {}).mapping || {});
        let errorText = '';
        if (!allSet) errorText = text.missingLane || '';
        else if (hasUnison && !this.data.unisonAllowed) errorText = text.unisonBlocked || '';
        this.setData({
            hasUnison,
            errorText,
            canConfirm: allSet && (!hasUnison || this.data.unisonAllowed),
        });
    },

    handleRowTap(event) {
        const role = event.currentTarget.dataset.role;
        const lanes = this.lanes;
        const labels = lanes.map((l) => laneLabel(this.doc, l));
        const done = (index) => {
            if (index === undefined || index < 0 || !lanes[index]) return;
            const rows = this.data.rows.map((r) => {
                if (r.role !== role) return r;
                const lane = lanes[index];
                return { ...r, lane, laneKey: this.laneKey(lane), laneLabel: labels[index], reason: '手动选择' };
            });
            this.setData({ rows });
            this.refreshState();
        };
        if (typeof wx.showActionSheet === 'function' && lanes.length <= 6) {
            wx.showActionSheet({
                itemList: labels,
                success: (res) => done(res.tapIndex),
            });
        } else {
            // lane 多于 6 个或宿主不支持 ActionSheet：循环切换
            const row = this.data.rows.find((r) => r.role === role);
            const current = row && row.lane ? lanes.findIndex((l) => sameLane(l, row.lane)) : -1;
            done((current + 1) % lanes.length);
        }
    },

    handleUnisonChange(event) {
        this.setData({ unisonAllowed: !!event.detail.value });
        this.refreshState();
    },

    handleConfirm() {
        if (!this.data.canConfirm) return;
        const text = (this.data.branding || {}).mapping || {};
        const sharedKeys = new Set();
        for (let i = 0; i < this.data.rows.length; i++) {
            for (let j = i + 1; j < this.data.rows.length; j++) {
                if (sameLane(this.data.rows[i].lane, this.data.rows[j].lane)) {
                    sharedKeys.add(this.data.rows[i].laneKey);
                }
            }
        }
        const bindings = this.data.rows.map((r) => ({
            role: r.role,
            partId: r.lane.partId,
            staff: r.lane.staff,
            voice: r.lane.voice,
            name: r.roleName,
            confirmed: true,
            ...(sharedKeys.has(r.laneKey) ? { allowUnison: true } : {}),
        }));
        // 先用网页端 projectChoir 验证，通过才落库（不绕过校验）
        const mapping = { version: 1, revision: this.model.revision, bindings };
        const proj = projectChoir(this.doc, mapping, this.model.revision);
        const blocking = proj.issues.filter((i) => ['roles', 'missing-lane', 'unsupported', 'polyphony', 'choice', 'duplicate', 'revision'].includes(i.code));
        if (!proj.doc || blocking.length) {
            const polyphony = blocking.find((i) => i.code === 'polyphony');
            const msg = polyphony
                ? '「' + (polyphony.role || '') + '」来源含和弦（同时多个音），本期不支持逐音分配，请换来源或回网页处理'
                : (text.invalid || '映射无效') + '：' + blocking.map((i) => i.code + (i.role ? '(' + i.role + ')' : '')).join('、');
            this.setData({ errorText: msg });
            return;
        }
        const unassigned = proj.issues.filter((i) => i.code === 'unassigned').length;
        const confirmed = confirmMapping(this.model, bindings);
        putSong(confirmed);
        const target = '/pages/select/select?songId=' + confirmed.id + (unassigned ? '&unassigned=' + unassigned : '');
        wx.redirectTo({ url: target });
    },
});
