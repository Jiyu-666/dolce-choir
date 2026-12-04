import { loadScoreDoc, scoreDocFromXml } from "../model/fromxml";
import { scoreDocToMusicXml } from "../model/toxml";
import { bindSurface, surfaceOf } from "../model/xmlsurface";
import { h } from "../score/xmltree";
import { assignDegrees } from "../model/jianpu";
import { tempoCandidatesOfDoc, tempoConflictsOfDoc, tempoEventsOfDoc, directionBeat } from "../model/playdoc";
import type { Accidental, Chord, Clef, Direction, Measure, Note, NoteType, Pitch, ScoreDoc } from "../model/doc";
import { SIMPLE_DIVISIONS } from "../model/doc";
import { RasterGlyphLookup, outlineTemplates, type RasterGlyphDict } from "../rasteromr/rasterglyphs";
import { recognizeRasterSong, type RasterSongResult } from "../rasteromr/song";
import type { StaffReviewPage, StaffReviewResult } from "../staffomr/review";
import type { SystemOp } from "../staffomr/score";
import rasterGlyphDict from "../rasteromr/rasterglyphs.json";
import staffGlyphMap from "../staffomr/glyphmap.json";

export interface PagePixels {
  width: number;
  height: number;
  data: Uint8Array | Uint8ClampedArray;
  kind?: number;
}

export interface ScannedPageProvider {
  pageIndex?: number;
  pageNumber?: number;
  width: number;
  height: number;
  pageWidth: number;
  pageHeight: number;
  view?: number[];
  rotate?: number;
  ctm?: number[];
  loadPixels: () => Promise<PagePixels> | PagePixels;
}

export interface CompactPageMeta {
  pageIndex: number;
  pageNumber: number;
  width: number;
  height: number;
  pageWidth: number;
  pageHeight: number;
  scale: number;
}

export interface ScannedRecognitionResult extends RasterSongResult {
  pageMetas: CompactPageMeta[];
}

export interface OmrAmbiguity {
  id: string;
  kind: "bar-duration" | "unknown-symbol" | "unassigned-staff" | "chord-polyphony" | "tempo-review" | "tempo-conflict" | "mark-conflict" | "edit-dropped";
  page?: number;
  partId?: string;
  measure?: number;
  beat?: number;
  entry?: number;
  markIndex?: number;
  system?: number;
  row?: number;
  count?: number;
  sum?: number;
  expect?: number;
  pitches?: string[];
  message: string;
  resolved: boolean;
}

const DURATION_FACTOR: Readonly<Record<NoteType, number>> = {
  maxima: 32,
  long: 16,
  breve: 8,
  whole: 4,
  half: 2,
  quarter: 1,
  eighth: 0.5,
  "16th": 0.25,
  "32nd": 0.125,
  "64th": 0.0625,
  "128th": 0.03125,
  "256th": 0.015625,
};

function computeDivisions(baseDivisions: number, type: NoteType, dots: number): number {
  const factor = DURATION_FACTOR[type] ?? 1;
  const dotMul = 2 - Math.pow(0.5, Math.max(0, dots));
  return Math.max(1, Math.round(baseDivisions * factor * dotMul));
}

function emptyFallbackXml(title = "OMR Score"): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <work><work-title>${title.replace(/[<>&]/g, "")}</work-title></work>
  <part-list><score-part id="P1"><part-name>P1</part-name></score-part></part-list>
  <part id="P1"><measure number="1"><attributes><divisions>24</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes><note><rest measure="yes"/><duration>96</duration><voice>1</voice></note></measure></part>
</score-partwise>`;
}

/** 创建离线五线谱查表器（使用内置裁剪字典与 Maestro 模板）。 */
export function createDefaultLookup(): RasterGlyphLookup {
  const look = new RasterGlyphLookup(rasterGlyphDict as unknown as RasterGlyphDict);
  look.templates = outlineTemplates(staffGlyphMap as unknown as Parameters<typeof outlineTemplates>[0]);
  return look;
}

/** 释放识别页面中的大尺寸位图/连通块缓存，只保留坐标盒与音乐结构。 */
export function stripHeavyPageData(res: RasterSongResult, opts?: { keepJianpuStrips?: boolean }): void {
  for (const p of res.pages) {
    const r = p.result;
    r.contours = null;
    r.ledger = null;
    r.raster = null;
    r.lyricStrips = [];
    r.harmonyStrips = [];
    r.labelStrips = [];
    r.timeStrips = [];
    r.wordStrips = [];
    r.headerStrips = [];
    if (!opts?.keepJianpuStrips) r.jianpuStrips = [];
    delete r.debugBlobs;
    delete r.debugNl;
    delete r.debugPrims;
    delete r.debugGroups;
    delete r.debugRest;
    (r.page as { inkTextSize?: unknown }).inkTextSize = undefined;
  }
}

/** 纯离线按页识别扫描版五线谱，逐页通过 provider 懒加载像素，并在结束后剥离重型像素数组。 */
export async function recognizeScannedPages(
  pageProviders: readonly ScannedPageProvider[],
  opts: {
    title?: string;
    look?: RasterGlyphLookup;
    onPage?: (done: number, total: number) => void | Promise<void>;
    cancelled?: () => boolean;
    noteIds?: boolean;
  } = {},
): Promise<ScannedRecognitionResult> {
  if (!pageProviders.length) throw new Error("没有可识别的扫描页面");
  const look = opts.look ?? createDefaultLookup();
  const OPS = {
    paintImageXObject: 85,
    paintInlineImageXObject: 86,
    paintImageMaskXObject: 87,
    save: 10,
    restore: 11,
    transform: 12,
  };

  const pdf = {
    numPages: pageProviders.length,
    async getPage(pn: number) {
      const p = pageProviders[pn - 1];
      if (!p) throw new Error(`页码越界: ${pn}`);
      let cachedObj: PagePixels | null = null;
      const view = p.view ? [...p.view] : [0, 0, p.pageWidth, p.pageHeight];
      const ctm = p.ctm ? [...p.ctm] : [p.pageWidth, 0, 0, p.pageHeight, 0, 0];
      return {
        pageNumber: pn,
        view,
        rotate: p.rotate ?? 0,
        getViewport({ scale = 1 }: { scale?: number }) {
          return { width: p.pageWidth * scale, height: p.pageHeight * scale };
        },
        async getOperatorList() {
          return {
            fnArray: [OPS.transform, OPS.paintImageXObject],
            argsArray: [ctm, ["img0"]],
          };
        },
        async getTextContent() {
          return { items: [] };
        },
        objs: {
          get(_id: string, cb: (obj: PagePixels | null) => void) {
            Promise.resolve(cachedObj ?? p.loadPixels()).then(
              (px) => {
                cachedObj = px;
                cb(px);
              },
              () => cb(null),
            );
          },
        },
        cleanup() {
          cachedObj = null;
        },
      };
    },
  };

  const res = await recognizeRasterSong([{ pdf, OPS }], look, {
    title: opts.title,
    noteIds: opts.noteIds !== false,
    cancelled: opts.cancelled,
    onPage: opts.onPage,
  });

  const pageMetas: CompactPageMeta[] = res.pages.map((p) => ({
    pageIndex: p.pn - 1,
    pageNumber: p.pn,
    width: pageProviders[p.pn - 1]?.width ?? p.result.page.width,
    height: pageProviders[p.pn - 1]?.height ?? p.result.page.height,
    pageWidth: pageProviders[p.pn - 1]?.pageWidth ?? p.result.page.width,
    pageHeight: pageProviders[p.pn - 1]?.pageHeight ?? p.result.page.height,
    scale: p.scale ?? (pageProviders[p.pn - 1] ? pageProviders[p.pn - 1]!.pageWidth / Math.max(1, pageProviders[p.pn - 1]!.width) : 1),
  }));
  // 保留紧凑索引同时释放重型位图数组
  void pageMetas;
  stripHeavyPageData(res);
  return { ...res, pageMetas };
}

function isLikelyPianoPart(part: ScoreDoc["songs"][number]["parts"][number], totalParts: number): boolean {
  const nm = (part.name || part.abbrev || "").toLowerCase();
  if (/piano|accomp|pno|keyboard|organ|伴奏|钢琴|钢伴/.test(nm)) return true;
  if (totalParts >= 2 && (part.staffCount ?? 1) >= 2) {
    const hasLyrics = part.measures.some((m) =>
      m.elements.some((e) => e.kind === "chord" && e.lyrics && e.lyrics.some((l) => l.text.length > 0)),
    );
    if (!hasLyrics) return true;
  }
  return false;
}

function formatPitchLabel(n: Note): string {
  if (!n.pitch) return "?";
  const alt = n.pitch.alter === 1 ? "#" : n.pitch.alter === -1 ? "b" : n.pitch.alter === 2 ? "##" : n.pitch.alter === -2 ? "bb" : "";
  return `${n.pitch.step}${alt}${n.pitch.octave}`;
}

function activeMeasureContext(part: ScoreDoc["songs"][number]["parts"][number], measureIndex: number, song: ScoreDoc["songs"][number]) {
  let divisions = SIMPLE_DIVISIONS;
  let time = song.time ?? { beats: 4, beatType: 4 };
  let fifths = song.key?.fifths ?? 0;
  for (let i = 0; i <= measureIndex && i < part.measures.length; i++) {
    const a = part.measures[i]?.attrs;
    if (a?.divisions) divisions = a.divisions;
    if (a?.time) time = a.time;
    if (a?.key) fifths = a.key.fifths;
  }
  return { divisions, time, fifths };
}

function measureVoiceDurationStats(
  part: ScoreDoc["songs"][number]["parts"][number],
  measureIndex: number,
  song: ScoreDoc["songs"][number],
): { ok: boolean; sum: number; expect: number } {
  const m = part.measures[measureIndex];
  if (!m) return { ok: false, sum: 0, expect: 0 };
  const { divisions, time } = activeMeasureContext(part, measureIndex, song);
  const expect = (divisions * 4 * time.beats) / time.beatType;
  const byVoice = new Map<string, number>();
  for (const e of m.elements) {
    if (e.kind !== "chord" || e.grace) continue;
    const k = `${e.staff}:${e.voice}`;
    byVoice.set(k, (byVoice.get(k) ?? 0) + (e.duration?.divisions ?? 0));
  }
  if (!byVoice.size) return { ok: false, sum: 0, expect };
  const sums = [...byVoice.values()];
  const bad = sums.find((s) => Math.abs(s - expect) >= 1e-3);
  return { ok: bad === undefined, sum: bad ?? sums[0]!, expect };
}

function measureVoiceDurationOk(
  part: ScoreDoc["songs"][number]["parts"][number],
  measureIndex: number,
  song: ScoreDoc["songs"][number],
): boolean {
  return measureVoiceDurationStats(part, measureIndex, song).ok;
}

/** 创建带实时 ScoreDoc 编辑、歧义拦截与 provenance 保持的五线谱校对会话。 */
export function createOmrReviewSession(
  result: StaffReviewResult<StaffReviewPage & Pick<RasterSongResult["pages"][number]["result"], "bars">> & { pageMetas?: CompactPageMeta[] },
  opts: { title?: string } = {},
) {
  let currentXml = result.xml ?? emptyFallbackXml(opts.title);
  let doc: ScoreDoc = loadScoreDoc(currentXml);
  const resolvedIds = new Set<string>();
  let tempoReviewed = false;
  const partHints = new Map<string, string>();
  type NoteLoc = { partId: string; measureIndex: number; entryIndex: number; noteIndex?: number };
  type NotePatch = {
    step?: Pitch["step"];
    alter?: number;
    octave?: number;
    rest?: boolean;
    type?: NoteType;
    dots?: number;
    accidental?: Accidental | null;
    voice?: number;
    staff?: number;
  };
  type RecordedMutation =
    | { type: "updateNote"; omrId?: string; loc: NoteLoc; patch: NotePatch }
    | { type: "splitChordVoice"; omrId?: string; createdOmrId?: string; loc: { partId: string; measureIndex: number; entryIndex: number }; opt: { keepNoteIndex?: number; primaryVoice?: number; secondaryVoice?: number } }
    | {
        type: "addNoteOrRest";
        anchorOmrId?: string;
        createdOmrId?: string;
        input: {
          partId: string;
          measureIndex: number;
          staff?: number;
          voice?: number;
          afterEntryIndex?: number;
          rest?: boolean;
          step?: Pitch["step"];
          alter?: number;
          octave?: number;
          type?: NoteType;
          dots?: number;
        };
      }
    | { type: "deleteNote"; omrId?: string; loc: NoteLoc }
    | {
        type: "updateMeasureMeta";
        anchorOmrId?: string;
        input: {
          partId: string;
          measureIndex: number;
          clef?: { sign: Clef["sign"]; line?: number; octaveChange?: number; staff?: number };
          fifths?: number;
          beats?: number;
          beatType?: number;
          applyToAllParts?: boolean;
        };
      }
    | { type: "upsertTempo"; input: { measureIndex: number; beat?: number; bpm: number } }
    | { type: "deleteTempo"; input: { measureIndex: number; beat?: number } }
    | {
        type: "updateLyric";
        omrId?: string;
        input: { partId: string; measureIndex: number; entryIndex: number; verse?: number; text: string; syllabic?: "single" | "begin" | "middle" | "end" };
      }
    | { type: "renamePart"; partId: string; name: string; hint?: "piano" | "vocal" }
    | { type: "fixMarkConflict"; markIndex: number; startOmrId?: string; endOmrId?: string; markType?: string; action: "remove" };
  const mutations: RecordedMutation[] = [];
  const droppedEdits: { id: string; partId?: string; measure?: number; message: string }[] = [];
  const initialOkMeasures = new Set<string>();
  const editedMeasures = new Set<string>();
  let synthSeq = 0;

  function captureInitialOkMeasures(): void {
    initialOkMeasures.clear();
    const song = doc.songs[0];
    if (!song) return;
    for (const part of song.parts) {
      for (let mi = 0; mi < part.measures.length; mi++) {
        if (measureVoiceDurationOk(part, mi, song)) {
          initialOkMeasures.add(`${part.id}:${mi}`);
        }
      }
    }
  }
  captureInitialOkMeasures();

  function entryOmrId(loc: { partId: string; measureIndex: number; entryIndex: number }): string | undefined {
    const song = doc.songs[0];
    const part = song?.parts.find((p) => p.id === loc.partId);
    const m = part?.measures[loc.measureIndex];
    const e = m?.elements[loc.entryIndex];
    if (!e || e.kind !== "chord") return undefined;
    return surfaceOf(e)?.getAttribute("id") ?? undefined;
  }

  function measureAnchorOmrId(partId: string, measureIndex: number): string | undefined {
    const song = doc.songs[0];
    const part = song?.parts.find((p) => p.id === partId);
    const m = part?.measures[measureIndex];
    if (!m) return undefined;
    for (const e of m.elements) {
      if (e.kind === "chord") {
        const id = surfaceOf(e)?.getAttribute("id");
        if (id) return id;
      }
    }
    return undefined;
  }

  function findLocByOmrId(omrId: string): { partId: string; measureIndex: number; entryIndex: number } | null {
    const song = doc.songs[0];
    if (!song) return null;
    for (const part of song.parts) {
      for (let mi = 0; mi < part.measures.length; mi++) {
        const m = part.measures[mi]!;
        for (let ei = 0; ei < m.elements.length; ei++) {
          const e = m.elements[ei]!;
          if (e.kind === "chord" && surfaceOf(e)?.getAttribute("id") === omrId) {
            return { partId: part.id, measureIndex: mi, entryIndex: ei };
          }
        }
      }
    }
    return null;
  }

  function findElementIdByOmrId(omrId: string): number | null {
    const loc = findLocByOmrId(omrId);
    if (!loc) return null;
    const part = doc.songs[0]?.parts.find((p) => p.id === loc.partId);
    const el = part?.measures[loc.measureIndex]?.elements[loc.entryIndex];
    return el ? el.id : null;
  }

  function omrIdByElementId(elementId: number): string | undefined {
    const song = doc.songs[0];
    if (!song) return undefined;
    for (const part of song.parts) {
      for (const m of part.measures) {
        for (const e of m.elements) {
          if (e.id === elementId) return surfaceOf(e)?.getAttribute("id") ?? undefined;
        }
      }
    }
    return undefined;
  }

  const pageMetas: CompactPageMeta[] =
    "pageMetas" in result && Array.isArray(result.pageMetas)
      ? result.pageMetas
      : result.pages.map((p) => ({
          pageIndex: p.pn - 1,
          pageNumber: p.pn,
          width: p.result.page.width,
          height: p.result.page.height,
          pageWidth: p.result.page.width,
          pageHeight: p.result.page.height,
          scale: p.scale ?? 1,
        }));

  /** 建立 Staff+bar.index → (partId, measureIndex) 的对应表，用于把原始识谱小节时值告警关联到当前 ScoreDoc。 */
  function buildStaffBarMap(): Map<string, { partId: string; measureIndex: number }> {
    const map = new Map<string, { partId: string; measureIndex: number }>();
    const score = result.score;
    if (!score) return map;
    score.parts.forEach((part, pi) => {
      const partId = `P${pi + 1}`;
      let measureNo = 0;
      score.systems.forEach((entry, si) => {
        const staves = part.scoreStaves.map((ss) => ss.staves[si]);
        const lead = staves.find((x) => x) ?? null;
        if (!lead) {
          const ref = entry.sys.staves.find((st) => st.bars.length);
          const barCount = ref ? Math.max(...entry.sys.staves.map((st) => st.bars.length)) : 0;
          measureNo += barCount;
          return;
        }
        const barCount = Math.max(...staves.map((st) => st?.bars.length ?? 0));
        for (let bi = 0; bi < barCount; bi++) {
          const mi = measureNo++;
          staves.forEach((st) => {
            if (!st) return;
            const pageIdx = result.pages.findIndex((p) => p.result.page === entry.page);
            map.set(`${pageIdx}:${st.index}:${bi}`, { partId, measureIndex: mi });
          });
        }
      });
    });
    return map;
  }

  function syncXmlFromDoc(): void {
    currentXml = scoreDocToMusicXml(doc);
  }

  function assignElementOmrId(ch: Chord, omrId: string): void {
    const surf = h("note", { id: omrId });
    bindSurface(ch, surf);
    if (ch.notes[0]) bindSurface(ch.notes[0], surf);
    for (let i = 1; i < ch.notes.length; i++) {
      bindSurface(ch.notes[i]!, h("note", { id: `${omrId}_${i}` }));
    }
  }

  function nextSynthOmrId(): string {
    let id = `omr_e${++synthSeq}`;
    while (findLocByOmrId(id)) id = `omr_e${++synthSeq}`;
    return id;
  }

  function markMeasureEdited(partId: string, measureIndex: number, cascadeTime = false): void {
    const song = doc.songs[0];
    const part = song?.parts.find((p) => p.id === partId);
    const maxM = part ? part.measures.length : measureIndex + 1;
    const to = cascadeTime ? maxM - 1 : measureIndex;
    for (let mi = measureIndex; mi <= to; mi++) {
      const key = `${partId}:${mi}`;
      editedMeasures.add(key);
      resolvedIds.delete(`bar:edited:${key}`);
    }
    for (const [k, loc] of buildStaffBarMap().entries()) {
      if (loc.partId === partId && loc.measureIndex >= measureIndex && loc.measureIndex <= to) {
        const [pageIdx, stIdx, bi] = k.split(":");
        resolvedIds.delete(`bar:${pageIdx}:${stIdx}:${bi}`);
      }
    }
  }

  function getAmbiguities(): OmrAmbiguity[] {
    const out: OmrAmbiguity[] = [];
    const song = doc.songs[0];
    const barMap = buildStaffBarMap();
    const emittedBarKeys = new Set<string>();

    // 1. 未对齐/未满拍小节
    result.pages.forEach((p, pageIdx) => {
      for (const b of p.result.bars) {
        if (b.full || b.split) continue;
        const loc = barMap.get(`${pageIdx}:${b.staff.index}:${b.index}`);
        if (loc) emittedBarKeys.add(`${loc.partId}:${loc.measureIndex}`);
        const id = `bar:${pageIdx}:${b.staff.index}:${b.index}`;
        const editedOk = loc && song
          ? (() => {
              const part = song.parts.find((pt) => pt.id === loc.partId);
              return part ? measureVoiceDurationOk(part, loc.measureIndex, song) : false;
            })()
          : false;
        out.push({
          id,
          kind: "bar-duration",
          page: pageIdx,
          partId: loc?.partId,
          measure: loc ? loc.measureIndex : b.index,
          sum: b.sum,
          expect: b.expect,
          message: `第 ${p.pn} 页${loc ? ` ${loc.partId} 第 ${loc.measureIndex + 1} 小节` : `第 ${b.index + 1} 小节`}拍数不匹配 (${b.sum.toFixed(3)} / ${b.expect.toFixed(3)})`,
          resolved: resolvedIds.has(id) || editedOk,
        });
      }
    });

    // 1b. 原先合规或经编辑的小节被改坏时重新标记为 bar-duration
    if (song) {
      for (const part of song.parts) {
        for (let mi = 0; mi < part.measures.length; mi++) {
          const key = `${part.id}:${mi}`;
          if (emittedBarKeys.has(key)) continue;
          if (!initialOkMeasures.has(key) && !editedMeasures.has(key)) continue;
          const stats = measureVoiceDurationStats(part, mi, song);
          if (stats.ok) continue;
          const id = `bar:edited:${key}`;
          out.push({
            id,
            kind: "bar-duration",
            partId: part.id,
            measure: mi,
            sum: stats.sum,
            expect: stats.expect,
            message: `${part.id} 第 ${mi + 1} 小节拍数不匹配 (${stats.sum.toFixed(3)} / ${stats.expect.toFixed(3)})`,
            resolved: resolvedIds.has(id),
          });
        }
      }
    }

    // 2. 未识别符号
    if ((result.stats.unknown ?? 0) > 0) {
      const id = "unknown:summary";
      out.push({
        id,
        kind: "unknown-symbol",
        count: result.stats.unknown,
        message: `存在 ${result.stats.unknown} 个未识别符号，请对照原图检查音高/休止/记号后确认`,
        resolved: resolvedIds.has(id),
      });
    }

    // 3. 未指派谱行
    const assignment = result.assignment();
    assignment.forEach((slots, si) => {
      slots.forEach((slot, ri) => {
        if (slot < 0) {
          const id = `staff:unassigned:${si}:${ri}`;
          out.push({
            id,
            kind: "unassigned-staff",
            system: si,
            row: ri,
            message: `第 ${si + 1} 系统第 ${ri + 1} 行谱表未分配到声部`,
            resolved: resolvedIds.has(id),
          });
        }
      });
    });

    // 4. 人声声部分部/和弦（多音未拆分）
    if (song) {
      for (const part of song.parts) {
        const hint = partHints.get(part.id);
        const isPiano = hint === "piano" || (hint !== "vocal" && isLikelyPianoPart(part, song.parts.length));
        if (isPiano) continue;
        part.measures.forEach((m, mi) => {
          m.elements.forEach((e, ei) => {
            if (e.kind !== "chord" || e.rest || e.notes.length <= 1) return;
            const id = `poly:${part.id}:${mi}:${ei}`;
            out.push({
              id,
              kind: "chord-polyphony",
              partId: part.id,
              measure: mi,
              entry: ei,
              pitches: e.notes.map(formatPitchLabel),
              message: `${part.name || part.id} 第 ${mi + 1} 小节存在同拍多音 (${e.notes.map(formatPitchLabel).join("/")})，请拆分声部或确认分部`,
              resolved: resolvedIds.has(id),
            });
          });
        });
      }

      // 5. 速度检查与冲突检查
      const conflicts = tempoConflictsOfDoc(song);
      if (conflicts.length > 0) {
        out.push({
          id: "tempo:conflict",
          kind: "tempo-conflict",
          measure: conflicts[0]![0]?.measure ?? 0,
          message: `第 ${(conflicts[0]![0]?.measure ?? 0) + 1} 小节存在冲突速度标记`,
          resolved: false,
        });
      } else {
        const events = tempoEventsOfDoc(song);
        if (!events.some((e) => e.measure === 0 && e.beat === 0)) {
          const id = "tempo:initial";
          out.push({
            id,
            kind: "tempo-review",
            measure: 0,
            beat: 0,
            message: "未识别到曲首速度记号（如 ♩ = 90 或曲中变速），请核对并确认速度设置",
            resolved: tempoReviewed || resolvedIds.has(id),
          });
        }
      }
      // 6. 跨声部或跨和弦音位的连线/延音记号冲突（projectChoir 严格拦截 mark）
      const elLoc = new Map<number, { partId: string; measure: number; staff: number; voice: number; isPiano: boolean }>();
      for (const part of song.parts) {
        const hint = partHints.get(part.id);
        const isPiano = hint === "piano" || (hint !== "vocal" && isLikelyPianoPart(part, song.parts.length));
        part.measures.forEach((m, mi) => {
          for (const e of m.elements) {
            elLoc.set(e.id, { partId: part.id, measure: mi, staff: e.staff, voice: e.voice, isPiano });
          }
        });
      }
      song.marks.forEach((mk, idx) => {
        const a = elLoc.get(mk.start);
        const b = elLoc.get(mk.end);
        if (!a || !b || a.isPiano || b.isPiano) return;
        const crossLane = a.partId !== b.partId || a.staff !== b.staff || a.voice !== b.voice;
        const mismatchNote = (mk.startNote ?? 0) !== (mk.endNote ?? 0);
        if (crossLane || mismatchNote) {
          out.push({
            id: `mark:${idx}`,
            kind: "mark-conflict",
            partId: a.partId,
            measure: a.measure,
            markIndex: idx,
            message: `${a.partId} 第 ${a.measure + 1} 小节存在跨声部或跨音位的连线记号 (${mk.type})，请显式移除或改回同声部`,
            resolved: false,
          });
        }
      });
    }

    for (const d of droppedEdits) {
      out.push({
        id: d.id,
        kind: "edit-dropped",
        partId: d.partId,
        measure: d.measure,
        message: d.message,
        resolved: resolvedIds.has(d.id),
      });
    }

    return out;
  }

  function noteBoxesObject(): Record<string, { page: number; box: { left: number; right: number; top: number; bottom: number }; step: string; octave: number; alter: number; rest: boolean }> {
    const out: Record<string, { page: number; box: { left: number; right: number; top: number; bottom: number }; step: string; octave: number; alter: number; rest: boolean }> = {};
    for (const [k, v] of result.noteBoxes.entries()) out[k] = v;
    return out;
  }

  function markBoxesObject(): Record<string, { page: number; box: { left: number; right: number; top: number; bottom: number }; kind: string }> {
    const out: Record<string, { page: number; box: { left: number; right: number; top: number; bottom: number }; kind: string }> = {};
    for (const [k, v] of result.markBoxes.entries()) out[k] = v;
    return out;
  }

  function getTempos(): { measure: number; beat: number; bpm: number }[] {
    const song = doc.songs[0];
    if (!song) return [];
    try {
      return tempoEventsOfDoc(song);
    } catch {
      return tempoCandidatesOfDoc(song).map((c) => ({ measure: c.measure, beat: c.beat, bpm: c.bpm }));
    }
  }

  function nextElementId(): number {
    let maxId = 0;
    const song = doc.songs[0];
    if (song) {
      for (const p of song.parts) {
        for (const m of p.measures) {
          for (const e of m.elements) {
            if (e.id > maxId) maxId = e.id;
          }
        }
      }
    }
    return maxId + 1;
  }

  function getPartsView() {
    const song = doc.songs[0];
    if (!song) return [];
    return song.parts.map((p, idx) => {
      const hint = partHints.get(p.id);
      const isPiano = hint === "piano" || (hint !== "vocal" && isLikelyPianoPart(p, song.parts.length));
      return {
        partIndex: idx,
        partId: p.id,
        name: p.name || p.id,
        abbrev: p.abbrev || "",
        staffCount: p.staffCount ?? 1,
        measureCount: p.measures.length,
        isPiano,
        hint: hint || (isPiano ? "piano" : "vocal"),
      };
    });
  }

  function getSystemsView() {
    const assignment = result.assignment();
    const score = result.score;
    return assignment.map((slots, si) => {
      const sysEntry = score?.systems[si];
      const pageIdx = sysEntry ? result.pages.findIndex((p) => p.result.page === sysEntry.page) : 0;
      return {
        systemIndex: si,
        pageIndex: Math.max(0, pageIdx),
        staves: slots.map((slot, ri) => {
          const st = sysEntry?.sys.staves[ri];
          const clef = st && sysEntry ? sysEntry.ctx.get(st)?.clef?.code ?? "" : "";
          return {
            rowIndex: ri,
            slot,
            clef,
            barCount: st?.bars.length ?? 0,
          };
        }),
      };
    });
  }

  function getMeasureDetail(partId: string, measureIndex: number) {
    const song = doc.songs[0];
    if (!song) return null;
    const part = song.parts.find((p) => p.id === partId);
    const m = part?.measures[measureIndex];
    if (!part || !m) return null;
    const ctx = activeMeasureContext(part, measureIndex, song);
    const entries = m.elements.map((e, ei) => {
      if (e.kind !== "chord") return { entryIndex: ei, kind: e.kind, staff: e.staff, voice: e.voice };
      const omrId = surfaceOf(e)?.getAttribute("id") ?? undefined;
      return {
        entryIndex: ei,
        kind: "chord" as const,
        id: e.id,
        omrId,
        staff: e.staff,
        voice: e.voice,
        rest: !!e.rest,
        duration: e.duration,
        notes: e.notes.map((n, ni) => ({
          noteIndex: ni,
          pitch: n.pitch,
          accidental: n.accidental ?? null,
          label: e.rest ? "Rest" : formatPitchLabel(n),
        })),
        lyrics: (e.lyrics ?? []).map((l) => ({ number: l.number, text: l.text })),
      };
    });
    return {
      partId,
      measureIndex,
      measureNumber: m.number,
      divisions: ctx.divisions,
      time: ctx.time,
      fifths: ctx.fifths,
      clefs: m.attrs?.clefs ?? [],
      durationOk: measureVoiceDurationOk(part, measureIndex, song),
      tempos: getTempos().filter((t) => t.measure === measureIndex),
      entries,
    };
  }

  function applyUpdateNote(loc: NoteLoc, patch: NotePatch): void {
    const song = doc.songs[0];
    const part = song?.parts.find((p) => p.id === loc.partId);
    const m = part?.measures[loc.measureIndex];
    const e = m?.elements[loc.entryIndex];
    if (!song || !part || !m || !e || e.kind !== "chord") {
      throw new Error(`找不到目标音符: ${loc.partId} m.${loc.measureIndex + 1} #${loc.entryIndex}`);
    }
    if (patch.rest === true) {
      e.rest = {};
      e.notes = [];
    } else if (patch.rest === false) {
      delete e.rest;
      if (!e.notes.length) {
        e.notes.push({ pitch: { step: patch.step ?? "C", alter: patch.alter ?? 0, octave: patch.octave ?? 4 } });
      }
    }
    if (!e.rest) {
      const ni = loc.noteIndex ?? 0;
      const target = e.notes[ni] ?? (e.notes[0] = { pitch: { step: "C", alter: 0, octave: 4 } });
      target.pitch = target.pitch ?? { step: "C", alter: 0, octave: 4 };
      if (patch.step !== undefined) target.pitch.step = patch.step;
      if (patch.alter !== undefined) target.pitch.alter = patch.alter;
      if (patch.octave !== undefined) target.pitch.octave = patch.octave;
      if (patch.accidental !== undefined) {
        if (patch.accidental === null) delete target.accidental;
        else target.accidental = patch.accidental;
      }
    }
    if (patch.type !== undefined || patch.dots !== undefined) {
      const { divisions } = activeMeasureContext(part, loc.measureIndex, song);
      const type = patch.type ?? e.duration.type ?? "quarter";
      const dots = patch.dots ?? e.duration.dots ?? 0;
      e.duration = { divisions: computeDivisions(divisions, type, dots), type, dots };
    }
    if (patch.voice !== undefined) e.voice = patch.voice;
    if (patch.staff !== undefined) e.staff = patch.staff;
    if (patch.type !== undefined || patch.dots !== undefined || patch.voice !== undefined || patch.staff !== undefined) {
      markMeasureEdited(loc.partId, loc.measureIndex);
    }
    assignDegrees(part, song.key ?? { fifths: 0 });
  }

  function updateNote(loc: NoteLoc, patch: NotePatch) {
    const omrId = entryOmrId(loc);
    applyUpdateNote(loc, patch);
    mutations.push({ type: "updateNote", omrId, loc: { ...loc }, patch: { ...patch } });
    syncXmlFromDoc();
    return getState();
  }

  function applySplitChordVoice(
    loc: { partId: string; measureIndex: number; entryIndex: number },
    opt: { keepNoteIndex?: number; primaryVoice?: number; secondaryVoice?: number } = {},
    createdOmrId?: string,
  ): void {
    const song = doc.songs[0];
    const part = song?.parts.find((p) => p.id === loc.partId);
    const m = part?.measures[loc.measureIndex];
    const e = m?.elements[loc.entryIndex];
    if (!song || !part || !m || !e || e.kind !== "chord" || e.rest || e.notes.length < 2) {
      throw new Error("只能对包含多个音的和弦执行声部拆分");
    }
    const keepIdx = opt.keepNoteIndex ?? 0;
    if (keepIdx < 0 || keepIdx >= e.notes.length) throw new Error("无效的音符索引");
    // 计算本小节精确起点，并固化后续元素及目标副声部的隐式 onset，避免插入后时间漂移
    const secondaryVoice = opt.secondaryVoice ?? ((opt.primaryVoice ?? e.voice) === 1 ? 2 : (opt.primaryVoice ?? e.voice) + 1);
    const ends = new Map<string, number>();
    const origStarts: number[] = [];
    for (let i = 0; i < m.elements.length; i++) {
      const el = m.elements[i]!;
      const key = `${el.staff}:${el.voice}`;
      const at = el.onset ?? ends.get(key) ?? 0;
      origStarts.push(at);
      if (el.kind === "chord" && !el.grace) ends.set(key, at + el.duration.divisions);
    }
    const targetOnset = origStarts[loc.entryIndex] ?? 0;
    for (let i = 0; i < m.elements.length; i++) {
      const el = m.elements[i]!;
      if ((i > loc.entryIndex || (el.staff === e.staff && el.voice === secondaryVoice)) && el.onset === undefined) {
        el.onset = origStarts[i];
      }
    }
    const kept = e.notes[keepIdx]!;
    const splitNotes = e.notes.filter((_, idx) => idx !== keepIdx);
    const primaryVoice = opt.primaryVoice ?? e.voice;
    e.voice = primaryVoice;
    e.notes = [kept];
    const splitChord: Chord = {
      kind: "chord",
      id: nextElementId(),
      notes: splitNotes.map((n) => ({ ...n, pitch: n.pitch ? { ...n.pitch } : undefined })),
      duration: { ...e.duration },
      voice: secondaryVoice,
      staff: e.staff,
      onset: targetOnset,
    };
    if (createdOmrId) assignElementOmrId(splitChord, createdOmrId);
    m.elements.splice(loc.entryIndex + 1, 0, splitChord);

    // 同步重绑 song.marks 到拆分后的音符位置，避免留下悬空的 startNote/endNote
    const movedMap = new Map<number, number>();
    let movedIdx = 0;
    for (let idx = 0; idx < e.notes.length + splitNotes.length; idx++) {
      if (idx !== keepIdx) movedMap.set(idx, movedIdx++);
    }
    for (const mk of song.marks) {
      if (mk.start === e.id) {
        const sn = mk.startNote ?? 0;
        if (sn === keepIdx) delete mk.startNote;
        else if (movedMap.has(sn)) {
          mk.start = splitChord.id;
          const ni = movedMap.get(sn)!;
          if (ni === 0) delete mk.startNote;
          else mk.startNote = ni;
        }
      }
      if (mk.end === e.id) {
        const en = mk.endNote ?? 0;
        if (en === keepIdx) delete mk.endNote;
        else if (movedMap.has(en)) {
          mk.end = splitChord.id;
          const ni = movedMap.get(en)!;
          if (ni === 0) delete mk.endNote;
          else mk.endNote = ni;
        }
      }
    }

    assignDegrees(part, song.key ?? { fifths: 0 });
  }

  function splitChordVoice(
    loc: { partId: string; measureIndex: number; entryIndex: number },
    opt: { keepNoteIndex?: number; primaryVoice?: number; secondaryVoice?: number } = {},
  ) {
    const omrId = entryOmrId(loc);
    const createdOmrId = nextSynthOmrId();
    applySplitChordVoice(loc, opt, createdOmrId);
    mutations.push({ type: "splitChordVoice", omrId, createdOmrId, loc: { ...loc }, opt: { ...opt } });
    syncXmlFromDoc();
    return getState();
  }

  function applyAddNoteOrRest(input: {
    partId: string;
    measureIndex: number;
    staff?: number;
    voice?: number;
    afterEntryIndex?: number;
    rest?: boolean;
    step?: Pitch["step"];
    alter?: number;
    octave?: number;
    type?: NoteType;
    dots?: number;
  }, createdOmrId?: string): void {
    const song = doc.songs[0];
    const part = song?.parts.find((p) => p.id === input.partId);
    const m = part?.measures[input.measureIndex];
    if (!song || !part || !m) throw new Error("找不到目标小节");
    const { divisions } = activeMeasureContext(part, input.measureIndex, song);
    const type = input.type ?? "quarter";
    const dots = input.dots ?? 0;
    const voice = input.voice ?? 1;
    const staff = input.staff ?? 1;
    const at = input.afterEntryIndex !== undefined ? Math.min(m.elements.length, Math.max(0, input.afterEntryIndex + 1)) : m.elements.length;

    // 按 (staff, voice) 独立累计游标，避免插入副声部时偏移主声部后续音符时刻
    const ends = new Map<string, number>();
    const origStarts: number[] = [];
    const targetKey = `${staff}:${voice}`;
    let newOnset = 0;
    for (let i = 0; i < m.elements.length; i++) {
      const el = m.elements[i]!;
      const key = `${el.staff}:${el.voice}`;
      const start = el.onset ?? ends.get(key) ?? 0;
      origStarts.push(start);
      if (el.kind === "chord" && !el.grace) ends.set(key, start + el.duration.divisions);
      if (i < at && key === targetKey) {
        newOnset = ends.get(targetKey) ?? start;
      }
    }
    for (let i = 0; i < m.elements.length; i++) {
      const el = m.elements[i]!;
      if ((el.staff !== staff || el.voice !== voice) && el.onset === undefined) {
        el.onset = origStarts[i];
      }
    }

    const chord: Chord = {
      kind: "chord",
      id: nextElementId(),
      notes: input.rest ? [] : [{ pitch: { step: input.step ?? "C", alter: input.alter ?? 0, octave: input.octave ?? 4 } }],
      ...(input.rest ? { rest: {} } : {}),
      duration: { divisions: computeDivisions(divisions, type, dots), type, dots },
      voice,
      staff,
      onset: newOnset,
    };
    if (createdOmrId) assignElementOmrId(chord, createdOmrId);
    m.elements.splice(at, 0, chord);
    markMeasureEdited(input.partId, input.measureIndex);
    assignDegrees(part, song.key ?? { fifths: 0 });
  }

  function addNoteOrRest(input: {
    partId: string;
    measureIndex: number;
    staff?: number;
    voice?: number;
    afterEntryIndex?: number;
    rest?: boolean;
    step?: Pitch["step"];
    alter?: number;
    octave?: number;
    type?: NoteType;
    dots?: number;
  }) {
    const anchorOmrId = input.afterEntryIndex !== undefined
      ? entryOmrId({ partId: input.partId, measureIndex: input.measureIndex, entryIndex: input.afterEntryIndex })
      : undefined;
    const createdOmrId = nextSynthOmrId();
    applyAddNoteOrRest(input, createdOmrId);
    mutations.push({ type: "addNoteOrRest", anchorOmrId, createdOmrId, input: { ...input } });
    syncXmlFromDoc();
    return getState();
  }

  function applyDeleteNote(loc: NoteLoc): void {
    const song = doc.songs[0];
    const part = song?.parts.find((p) => p.id === loc.partId);
    const m = part?.measures[loc.measureIndex];
    const e = m?.elements[loc.entryIndex];
    if (!song || !part || !m || !e) throw new Error("找不到目标元素");
    if (e.kind === "chord" && e.notes.length > 1 && loc.noteIndex !== undefined) {
      e.notes.splice(loc.noteIndex, 1);
    } else {
      m.elements.splice(loc.entryIndex, 1);
    }
    markMeasureEdited(loc.partId, loc.measureIndex);
    assignDegrees(part, song.key ?? { fifths: 0 });
  }

  function deleteNote(loc: NoteLoc) {
    const omrId = entryOmrId(loc);
    applyDeleteNote(loc);
    mutations.push({ type: "deleteNote", omrId, loc: { ...loc } });
    syncXmlFromDoc();
    return getState();
  }

  const VALID_BEAT_TYPES = new Set([1, 2, 4, 8, 16, 32, 64]);

  function applyUpdateMeasureMeta(input: {
    partId: string;
    measureIndex: number;
    clef?: { sign: Clef["sign"]; line?: number; octaveChange?: number; staff?: number };
    fifths?: number;
    beats?: number;
    beatType?: number;
    applyToAllParts?: boolean;
  }): void {
    const song = doc.songs[0];
    if (!song) throw new Error("曲目为空");
    if (input.beats !== undefined || input.beatType !== undefined) {
      if (input.beats === undefined || input.beatType === undefined) {
        throw new Error("修改拍号时必须同时提供 beats 与 beatType");
      }
      if (!Number.isInteger(input.beats) || input.beats < 1 || input.beats > 64) {
        throw new Error("无效的拍号分子 (beats 必须为 1–64 的正整数)");
      }
      if (!Number.isInteger(input.beatType) || !VALID_BEAT_TYPES.has(input.beatType)) {
        throw new Error("无效的拍号分母 (beatType 必须为 1/2/4/8/16/32/64)");
      }
    }
    const targets = input.applyToAllParts
      ? song.parts
      : song.parts.filter((p) => p.id === input.partId);
    if (!targets.length) throw new Error(`找不到声部 ${input.partId}`);

    for (const part of targets) {
      const m: Measure | undefined = part.measures[input.measureIndex];
      if (!m) continue;
      m.attrs = m.attrs ?? {};
      if (input.clef && part.id === input.partId) {
        const staffNo = input.clef.staff ?? 1;
        const clefs = (m.attrs.clefs ?? []).filter((c) => (c.staff ?? 1) !== staffNo);
        clefs.push({ ...input.clef, staff: staffNo });
        m.attrs.clefs = clefs;
      }
      if (input.fifths !== undefined) {
        m.attrs.key = { ...(m.attrs.key ?? {}), fifths: input.fifths };
        if (input.measureIndex === 0) song.key = { ...(song.key ?? { fifths: 0 }), fifths: input.fifths };
        assignDegrees(part, song.key ?? { fifths: 0 });
      }
      if (input.beats !== undefined && input.beatType !== undefined) {
        m.attrs.time = { beats: input.beats, beatType: input.beatType };
        if (input.measureIndex === 0) song.time = { beats: input.beats, beatType: input.beatType };
        markMeasureEdited(part.id, input.measureIndex, true);
      }
    }
  }

  function updateMeasureMeta(input: {
    partId: string;
    measureIndex: number;
    clef?: { sign: Clef["sign"]; line?: number; octaveChange?: number; staff?: number };
    fifths?: number;
    beats?: number;
    beatType?: number;
    applyToAllParts?: boolean;
  }) {
    const anchorOmrId = !input.applyToAllParts ? measureAnchorOmrId(input.partId, input.measureIndex) : undefined;
    applyUpdateMeasureMeta(input);
    mutations.push({
      type: "updateMeasureMeta",
      anchorOmrId,
      input: { ...input, clef: input.clef ? { ...input.clef } : undefined },
    });
    syncXmlFromDoc();
    return getState();
  }

  function applyUpsertTempo(input: { measureIndex: number; beat?: number; bpm: number }): void {
    const song = doc.songs[0];
    if (!song || !song.parts.length) throw new Error("曲目为空");
    const bpm = Number(input.bpm);
    if (!Number.isFinite(bpm) || bpm <= 0) throw new Error("无效的速度 BPM");
    const measureIndex = Math.max(0, Math.floor(input.measureIndex));
    const beat = Math.max(0, Number(input.beat ?? 0));

    // 先清理同位置旧速度标记，避免产生冲突
    for (const part of song.parts) {
      const m = part.measures[measureIndex];
      if (!m || !m.directions) continue;
      let div = part.measures[0]?.attrs?.divisions ?? 1;
      for (let i = 0; i <= measureIndex; i++) if (part.measures[i]?.attrs?.divisions) div = part.measures[i]!.attrs!.divisions!;
      m.directions = m.directions.filter((d) => {
        const hasTempo = d.sound?.tempo !== undefined || d.tempo?.perMinute !== undefined;
        if (!hasTempo) return true;
        const b = directionBeat(m, d, div).toFloat();
        return Math.abs(b - beat) > 1e-4;
      });
    }

    // 写入所有拥有该小节的声部（全局同值不冲突，确保任一声部映射均保留曲中变速）
    for (const part of song.parts) {
      const m = part.measures[measureIndex];
      if (!m) continue;
      let div = part.measures[0]?.attrs?.divisions ?? 1;
      for (let i = 0; i <= measureIndex; i++) if (part.measures[i]?.attrs?.divisions) div = part.measures[i]!.attrs!.divisions!;
      const dir: Direction = {
        type: "metronome",
        placement: "above",
        tempo: { beatUnit: "quarter", perMinute: bpm },
        sound: { tempo: bpm },
        onset: Math.round(beat * div),
        afterElements: 0,
      };
      m.directions = [...(m.directions ?? []), dir];
    }
    tempoReviewed = true;
    if (measureIndex === 0 && Math.abs(beat) < 1e-4) resolvedIds.add("tempo:initial");
  }

  function upsertTempo(input: { measureIndex: number; beat?: number; bpm: number }) {
    applyUpsertTempo(input);
    mutations.push({ type: "upsertTempo", input: { ...input } });
    syncXmlFromDoc();
    return getState();
  }

  function applyDeleteTempo(input: { measureIndex: number; beat?: number }): void {
    const song = doc.songs[0];
    if (!song) return;
    const measureIndex = Math.max(0, Math.floor(input.measureIndex));
    const beat = Math.max(0, Number(input.beat ?? 0));
    for (const part of song.parts) {
      const m = part.measures[measureIndex];
      if (!m || !m.directions) continue;
      let div = part.measures[0]?.attrs?.divisions ?? 1;
      for (let i = 0; i <= measureIndex; i++) if (part.measures[i]?.attrs?.divisions) div = part.measures[i]!.attrs!.divisions!;
      m.directions = m.directions.filter((d) => {
        const hasTempo = d.sound?.tempo !== undefined || d.tempo?.perMinute !== undefined;
        if (!hasTempo) return true;
        return Math.abs(directionBeat(m, d, div).toFloat() - beat) > 1e-4;
      });
    }
  }

  function deleteTempo(input: { measureIndex: number; beat?: number }) {
    applyDeleteTempo(input);
    mutations.push({ type: "deleteTempo", input: { ...input } });
    syncXmlFromDoc();
    return getState();
  }

  function applyUpdateLyric(input: {
    partId: string;
    measureIndex: number;
    entryIndex: number;
    verse?: number;
    text: string;
    syllabic?: "single" | "begin" | "middle" | "end";
  }): void {
    const song = doc.songs[0];
    const part = song?.parts.find((p) => p.id === input.partId);
    const m = part?.measures[input.measureIndex];
    const e = m?.elements[input.entryIndex];
    if (!song || !part || !m || !e || e.kind !== "chord") throw new Error("找不到目标音符");
    const verse = input.verse ?? 1;
    const trimmed = String(input.text ?? "").trim();
    const rest = (e.lyrics ?? []).filter((l) => l.number !== verse);
    if (trimmed) {
      rest.push({ number: verse, text: trimmed, syllabic: input.syllabic ?? "single" });
    }
    rest.sort((a, b) => a.number - b.number);
    if (rest.length) e.lyrics = rest;
    else delete e.lyrics;
  }

  function updateLyric(input: {
    partId: string;
    measureIndex: number;
    entryIndex: number;
    verse?: number;
    text: string;
    syllabic?: "single" | "begin" | "middle" | "end";
  }) {
    const omrId = entryOmrId(input);
    applyUpdateLyric(input);
    mutations.push({ type: "updateLyric", omrId, input: { ...input } });
    syncXmlFromDoc();
    return getState();
  }

  function applyRenamePart(partId: string, name: string, hint?: "piano" | "vocal"): void {
    const song = doc.songs[0];
    const part = song?.parts.find((p) => p.id === partId);
    if (!part) throw new Error(`找不到声部 ${partId}`);
    part.name = name;
    if (hint) partHints.set(partId, hint);
    const idx = song.parts.indexOf(part);
    if (result.score?.parts[idx]) result.score.parts[idx]!.name = name;
  }

  function renamePart(partId: string, name: string, hint?: "piano" | "vocal") {
    applyRenamePart(partId, name, hint);
    mutations.push({ type: "renamePart", partId, name, hint });
    syncXmlFromDoc();
    return getState();
  }

  function replayMutations(): void {
    droppedEdits.length = 0;
    editedMeasures.clear();
    partHints.clear();
    for (let idx = 0; idx < mutations.length; idx++) {
      const mut = mutations[idx]!;
      try {
        if (mut.type === "updateNote") {
          let resolved: { partId: string; measureIndex: number; entryIndex: number } | null;
          if (mut.omrId) {
            resolved = findLocByOmrId(mut.omrId);
            if (!resolved) throw new Error(`原音符 (${mut.omrId}) 已不在当前谱面结构中`);
          } else {
            const curId = entryOmrId(mut.loc);
            if (curId) throw new Error(`原音符位置已被其他识谱音符 (${curId}) 占据`);
            resolved = mut.loc;
          }
          applyUpdateNote({ ...mut.loc, ...resolved }, mut.patch);
        } else if (mut.type === "splitChordVoice") {
          let resolved: { partId: string; measureIndex: number; entryIndex: number } | null;
          if (mut.omrId) {
            resolved = findLocByOmrId(mut.omrId);
            if (!resolved) throw new Error(`原和弦 (${mut.omrId}) 已不在当前谱面结构中`);
          } else {
            const curId = entryOmrId(mut.loc);
            if (curId) throw new Error(`原和弦位置已被其他识谱音符 (${curId}) 占据`);
            resolved = mut.loc;
          }
          applySplitChordVoice(resolved, mut.opt, mut.createdOmrId);
        } else if (mut.type === "addNoteOrRest") {
          let inp = mut.input;
          if (mut.anchorOmrId) {
            const anchor = findLocByOmrId(mut.anchorOmrId);
            if (!anchor) throw new Error(`锚点音符 (${mut.anchorOmrId}) 已不在当前谱面结构中`);
            inp = { ...inp, partId: anchor.partId, measureIndex: anchor.measureIndex, afterEntryIndex: anchor.entryIndex };
          }
          applyAddNoteOrRest(inp, mut.createdOmrId);
        } else if (mut.type === "deleteNote") {
          let resolved: { partId: string; measureIndex: number; entryIndex: number } | null;
          if (mut.omrId) {
            resolved = findLocByOmrId(mut.omrId);
            if (!resolved) throw new Error(`原音符 (${mut.omrId}) 已不在当前谱面结构中`);
          } else {
            const curId = entryOmrId(mut.loc);
            if (curId) throw new Error(`原音符位置已被其他识谱音符 (${curId}) 占据`);
            resolved = mut.loc;
          }
          applyDeleteNote({ ...mut.loc, ...resolved });
        } else if (mut.type === "updateMeasureMeta") {
          let inp = mut.input;
          if (mut.anchorOmrId) {
            const anchor = findLocByOmrId(mut.anchorOmrId);
            if (!anchor) throw new Error(`原小节 (${mut.input.partId} m.${mut.input.measureIndex + 1}) 已不在当前谱面结构中`);
            inp = { ...inp, partId: anchor.partId, measureIndex: anchor.measureIndex };
          }
          applyUpdateMeasureMeta(inp);
        } else if (mut.type === "upsertTempo") {
          applyUpsertTempo(mut.input);
        } else if (mut.type === "deleteTempo") {
          applyDeleteTempo(mut.input);
        } else if (mut.type === "updateLyric") {
          let resolved: { partId: string; measureIndex: number; entryIndex: number } | null;
          if (mut.omrId) {
            resolved = findLocByOmrId(mut.omrId);
            if (!resolved) throw new Error(`原音符 (${mut.omrId}) 已不在当前谱面结构中`);
          } else {
            const curId = entryOmrId(mut.input);
            if (curId) throw new Error(`原音符位置已被其他识谱音符 (${curId}) 占据`);
            resolved = mut.input;
          }
          applyUpdateLyric({ ...mut.input, ...resolved });
        } else if (mut.type === "renamePart") {
          applyRenamePart(mut.partId, mut.name, mut.hint);
        } else if (mut.type === "fixMarkConflict") {
          const song = doc.songs[0];
          if (song && (mut.startOmrId || mut.endOmrId)) {
            const sId = mut.startOmrId ? findElementIdByOmrId(mut.startOmrId) : null;
            const eId = mut.endOmrId ? findElementIdByOmrId(mut.endOmrId) : null;
            const mi = song.marks.findIndex((mk) =>
              (sId === null || mk.start === sId) &&
              (eId === null || mk.end === eId) &&
              (!mut.markType || mk.type === mut.markType),
            );
            if (mi >= 0) song.marks.splice(mi, 1);
          } else if (song && mut.markIndex >= 0 && mut.markIndex < song.marks.length) {
            song.marks.splice(mut.markIndex, 1);
          }
        }
      } catch (err) {
        const partId = "loc" in mut ? mut.loc.partId : "input" in mut && "partId" in mut.input ? mut.input.partId : "partId" in mut ? mut.partId : undefined;
        const measure = "loc" in mut ? mut.loc.measureIndex : "input" in mut && "measureIndex" in mut.input ? mut.input.measureIndex : undefined;
        droppedEdits.push({
          id: `edit-dropped:${idx}`,
          partId,
          measure,
          message: `重建系统/谱表后，先前编辑 (${mut.type}) 无法套用：${err instanceof Error ? err.message : String(err)}`,
        });
      }
    }
    syncXmlFromDoc();
  }

  function rebuildSlots(slots: number[][]) {
    const rebuilt = result.rebuild(slots);
    result.score = rebuilt.score;
    currentXml = rebuilt.xml;
    doc = loadScoreDoc(currentXml);
    captureInitialOkMeasures();
    replayMutations();
    return getState();
  }

  function restructureSystem(op: SystemOp) {
    if (!result.restructure) return null;
    const out = result.restructure(op);
    if (!out) return null;
    result.score = out.score;
    currentXml = out.xml;
    doc = loadScoreDoc(currentXml);
    captureInitialOkMeasures();
    replayMutations();
    return getState();
  }

  function resolveAmbiguity(id: string) {
    if (id === "tempo:conflict") {
      throw new Error("存在冲突的速度标记，请先修正或删除冲突的速度点");
    }
    if (id.startsWith("mark:")) {
      throw new Error("跨声部连线冲突必须显式移除或调整声部，不可直接跳过");
    }
    resolvedIds.add(id);
    if (id === "tempo:initial") tempoReviewed = true;
    return getState();
  }

  function fixMarkConflict(markIndex: number, action: "remove" = "remove") {
    const song = doc.songs[0];
    if (!song || markIndex < 0 || markIndex >= song.marks.length) {
      throw new Error("无效的连线记号索引");
    }
    const mk = song.marks[markIndex]!;
    const startOmrId = omrIdByElementId(mk.start);
    const endOmrId = omrIdByElementId(mk.end);
    const markType = mk.type;
    if (action === "remove") {
      song.marks.splice(markIndex, 1);
    }
    mutations.push({ type: "fixMarkConflict", markIndex, startOmrId, endOmrId, markType, action });
    syncXmlFromDoc();
    return getState();
  }

  function exportMusicXml(): string {
    const ambiguities = getAmbiguities();
    const unresolved = ambiguities.filter((a) => !a.resolved);
    if (unresolved.length > 0) {
      throw new Error(`AMBIGUITY_UNRESOLVED: 仍有 ${unresolved.length} 项歧义未处理（${unresolved[0]!.message}）`);
    }
    const song = doc.songs[0];
    if (song) tempoEventsOfDoc(song); // 再次校验无速度冲突
    syncXmlFromDoc();
    return currentXml;
  }

  function getState() {
    const ambiguities = getAmbiguities();
    const hasAmbiguity = ambiguities.some((a) => !a.resolved);
    return {
      xml: currentXml,
      doc,
      stats: result.stats,
      pages: pageMetas,
      systems: getSystemsView(),
      parts: getPartsView(),
      assignment: result.assignment(),
      ambiguities,
      hasAmbiguity,
      tempos: getTempos(),
      noteBoxes: noteBoxesObject(),
      markBoxes: markBoxesObject(),
    };
  }

  return {
    getState,
    getAmbiguities,
    getMeasureDetail,
    updateNote,
    splitChordVoice,
    addNoteOrRest,
    deleteNote,
    updateMeasureMeta,
    upsertTempo,
    deleteTempo,
    updateLyric,
    renamePart,
    rebuildSlots,
    restructureSystem,
    resolveAmbiguity,
    fixMarkConflict,
    exportMusicXml,
    // 保留直接访问内部字段以备扩展测试
    scoreDocFromXml,
  };
}
