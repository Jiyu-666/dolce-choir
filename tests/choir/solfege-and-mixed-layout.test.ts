import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Chord, Note, Part, Pitch } from "../../src/model/doc";
import { loadScoreDoc } from "../../src/model/fromxml";
import { applySolfegeMode, assignDegrees, describeNoteSolfege, keySpelling, type SolfegeMode } from "../../src/model/jianpu";
import { inkBounds } from "../../src/mixed/ink";
import { JIANPU_COLUMN, JIANPU_DIGIT, JIANPU_KEY, JIANPU_ROW, JIANPU_TIME } from "../../src/mixed/jianpuoverlay";
import { AccidentalGlyph } from "../../src/engrave/accidental";
import { MixedOptions } from "../../src/mixed/model";
import { STAFF_SYSTEM } from "../../src/mixed/prims";
import { GraphicLine, TextFrame, type PageItem } from "../../src/pagetree/pageitem";
import { GlyphCodes } from "../../src/smufl/smufl";
import { projectChoir, ROLES } from "../../src/choir/mapping";
import { compilePerformance } from "../../src/choir/performance";
import { checkJianpuOverlaps, createWechatMetaData, layoutChoirPages } from "../../src/wechat/entries/layout";

const score = (name: string) => loadScoreDoc(readFileSync(name, "utf8"));
const publicScore = (name: string) => score(`public/choir/${name}.musicxml`);
const dMajor = () => {
  const parts = [
    ["S", "F", 1, 4], ["A", "D", 0, 4], ["T", "C", 1, 4], ["B", "D", 0, 3], ["Pno", "D", 0, 4],
  ] as const;
  return loadScoreDoc("<score-partwise><part-list>" + parts.map(([id]) =>
    `<score-part id="${id}"><part-name>${id === "Pno" ? "Piano" : id}</part-name></score-part>`).join("")
    + "</part-list>" + parts.map(([id, step, alter, octave]) =>
      `<part id="${id}"><measure number="1"><attributes><divisions>1</divisions><key><fifths>2</fifths></key></attributes>`
      + `<note><pitch><step>${step}</step><alter>${alter}</alter><octave>${octave}</octave></pitch>`
      + "<duration>4</duration><type>whole</type></note></measure></part>").join("") + "</score-partwise>");
};
const regressionScore = (name: string) => name === "D-major fixture" ? dMajor() : publicScore(name);
const chords = (part: Part): Chord[] => part.measures.flatMap((m) => m.elements.filter((e): e is Chord => e.kind === "chord"));
const pitched = (part: Part): (Note & { pitch: Pitch })[] =>
  chords(part).flatMap((c) => c.notes).filter((n): n is Note & { pitch: Pitch } => !!n.pitch);

function progression(keys: (number | null)[], pitches: [Pitch["step"], number][][]) {
  const measures = pitches.map((notes, i) =>
    `<measure number="${i + 1}">${keys[i] === null ? "" : `<attributes><divisions>4</divisions><key><fifths>${keys[i]}</fifths><mode>${keys.length === 1 ? "minor" : "major"}</mode></key></attributes>`}
    ${notes.map(([step, alter]) => `<note><pitch><step>${step}</step><alter>${alter}</alter><octave>4</octave></pitch><duration>4</duration><type>quarter</type></note>`).join("")}</measure>`);
  return loadScoreDoc(`<score-partwise><part-list><score-part id="S"><part-name>S</part-name></score-part></part-list><part id="S">${measures.join("")}</part></score-partwise>`);
}

describe("fixed and movable do", () => {
  it.each([
    ["D-major fixture", 2, "F", 1, 3, 4, "sharp"],
    ["D-major fixture", 2, "C", 1, 7, 1, "sharp"],
    ["jasmine-flower", -1, "B", -1, 4, 7, "flat"],
    ["demo", 0, "C", 0, 1, 1, undefined],
  ] as const)("spells %s (%s fifths), %s/%s", (name, fifths, step, alter, relative, absolute, accidental) => {
    const doc = regressionScore(name);
    const before = JSON.stringify(doc);
    expect(doc.songs[0]!.parts[0]!.measures[0]!.attrs!.key!.fifths).toBe(fifths);
    const find = (parts: Part[]) => parts.flatMap(pitched).find((n) => n.pitch.step === step && n.pitch.alter === alter)!;
    const movable = find(doc.songs[0]!.parts);
    const converted = applySolfegeMode(doc, "fixed");
    const fixed = find(converted.songs[0]!.parts);
    expect(movable.degree).toMatchObject({ number: relative });
    expect(movable.degree?.accidental).toBeUndefined();
    expect(fixed.degree).toMatchObject({ number: absolute });
    expect(fixed.degree?.accidental).toBe(accidental);
    expect(fixed).not.toBe(movable);
    expect(JSON.stringify(doc)).toBe(before);
    expect(applySolfegeMode(converted, "movable")).toEqual(doc);
  });

  it("keeps La as the tonic in A minor and follows C → G → D", () => {
    const minor = progression([0], [[["A", 0], ["C", 0]]]).songs[0]!.parts[0]!;
    expect(keySpelling(minor.measures[0]!.attrs!.key!)).toBe("C");
    expect(pitched(minor).map((n) => n.degree!.number)).toEqual([6, 1]);
    const modulation = progression([0, 1, 2], [[["C", 0], ["F", 0]], [["G", 0], ["F", 1]], [["D", 0], ["F", 1]]]);
    const part = modulation.songs[0]!.parts[0]!;
    assignDegrees(part);
    expect(pitched(part).map((n) => [n.degree!.number, n.degree!.accidental])).toEqual([
      [1, undefined], [4, undefined], [1, undefined], [7, undefined], [1, undefined], [3, undefined],
    ]);
  });

  it("carries accidentals through a measure and starts them fresh in the next", () => {
    const part = progression([2, null], [[["F", 1], ["F", 1], ["F", 0], ["F", 0]], [["F", 1]]]).songs[0]!.parts[0]!;
    assignDegrees(part, { solfege: "fixed" });
    expect(pitched(part).map((n) => [n.degree!.number, n.degree!.accidental])).toEqual([
      [4, "sharp"], [4, undefined], [4, "natural"], [4, undefined], [4, "sharp"],
    ]);
    expect(describeNoteSolfege({ step: "F", alter: 1, octave: 4 }, { fifths: 2 }, -1)).toEqual({
      midi: 66,
      pitchName: "F♯4",
      movable: { digit: 3, octaveShift: 1, accidental: undefined, label: "3 (Mi)", solfegeName: "Mi" },
      fixed: { digit: 4, octaveShift: 1, accidental: "sharp", label: "♯4 (♯Fa)", solfegeName: "♯Fa" },
    });
  });
});

const fixtures = [
  "public/choir/demo.musicxml",
  "public/choir/jasmine-flower.musicxml",
  "testdata/choir/雨后轻风有香.musicxml",
];

for (const path of fixtures) {
  // The project keeps private corpus files out of the repository.
  describe.skipIf(!existsSync(path) && path.startsWith("testdata/"))(path, () => {
    it.each<SolfegeMode>(["movable", "fixed"])("has zero vertical and horizontal collisions at 375 pt in %s do", (solfegeMode) => {
      const result = layoutChoirPages({ doc: score(path), view: "mixed", widthPt: 375, solfegeMode });
      expect(result.overlaps).toEqual([]);
      expect(result.jianpuOverlaps).toEqual([]);
      expect(checkJianpuOverlaps(result.pages, 0.25)).toEqual([]);
    });
  });
}

it.each<SolfegeMode>(["movable", "fixed"])("lays out D-major SATB and piano without collisions in %s do", (solfegeMode) => {
  const result = layoutChoirPages({ doc: dMajor(), view: "mixed", widthPt: 375, solfegeMode });
  expect(result.overlaps).toEqual([]);
  expect(result.jianpuOverlaps).toEqual([]);
  expect(checkJianpuOverlaps(result.pages, 0.25)).toEqual([]);
});

it.each<SolfegeMode>(["movable", "fixed"])("aligns the opening Jasmine Flower vocal rests in %s do at 375 pt", (solfegeMode) => {
  const layout = layoutChoirPages({ doc: publicScore("jasmine-flower"), view: "mixed", widthPt: 375, solfegeMode });
  expect(checkJianpuOverlaps(layout.pages)).toEqual([]);
  const page = layout.pages[0]!;
  const system = page.root.children.find((item) => item.classes.has(STAFF_SYSTEM))!;
  const ptPerUnit = system.matrix.scaleY * page.geometry.ptPerUnit;
  const { mixStaffDist, mixStaffHeight } = layout.score.options;
  const rows = system.children.filter((measure) => measure.x === 0)
    .flatMap((measure) => measure.children.filter((item) => item.classes.has(JIANPU_ROW)));
  expect(rows.map((row) => layout.score.systems[0]!.staves[row.data as number]!.part().pid)).toEqual(ROLES);

  const barlines = system.children.filter((item): item is GraphicLine =>
    item instanceof GraphicLine && item.ident?.kind === "barline" && item.ident.measure === 0 &&
    item.ident.edge === "after" && Math.abs(Math.abs(item.p1.y - item.p0.y) - mixStaffHeight) < 1e-6);
  expect(barlines).toHaveLength(4);
  for (const [i, row] of rows.entries()) {
    const voice = ROLES[i];
    const key = row.children.find((item) => item.classes.has(JIANPU_KEY));
    const time = row.children.find((item) => item.classes.has(JIANPU_TIME));
    const first = row.children.find((item) => item.classes.has(JIANPU_COLUMN))!;
    const digit = first.children.find((item) => item.classes.has(JIANPU_DIGIT)) as TextFrame;
    expect(digit.text).toBe("0");
    const barline = barlines[i]!;
    const barlineTop = barline.y + Math.min(barline.p0.y, barline.p1.y);
    expect.soft(Math.abs(barlineTop - row.pos(system).y) * ptPerUnit, voice).toBeLessThan(2);
    expect.soft(key, voice).toBeDefined();
    expect.soft(time, voice).toBeDefined();
    if (key && time) {
      expect(key instanceof TextFrame ? key.text : key.children.map((item) => (item as TextFrame).text).join(""))
        .toBe(solfegeMode === "movable" ? "1=F" : "1=C [F]");
      expect(time.children.filter((item): item is TextFrame => item instanceof TextFrame).map((item) => item.text))
        .toEqual(["4", "4"]);
      const digitBox = inkBounds(digit).offset(first.x, first.y);
      const digitCenter = digitBox.top + digitBox.height / 2;
      for (const item of [key, time]) {
        const box = inkBounds(item);
        expect(Math.abs(box.top + box.height / 2 - digitCenter) * ptPerUnit, voice).toBeLessThan(2);
      }
    }
  }
  const soprano = rows[0]!;
  const alto = rows[1]!;
  const tempo = soprano.parent!.children.filter((item): item is TextFrame => item instanceof TextFrame)
    .filter((item) => item.text === "Andante" || item.text === "84");
  expect(tempo.map((item) => item.text)).toEqual(["Andante", "84"]);
  const sopranoBox = inkBounds(soprano);
  for (const item of tempo) expect(inkBounds(item).bottom).toBeLessThan(sopranoBox.top);
  // Soprano and Alto have the same clef and rests. The tempo should sit above
  // the Jianpu row without increasing the gap to the top staff line.
  const sopranoGapPt = -sopranoBox.bottom * ptPerUnit;
  const altoGapPt = -inkBounds(alto).bottom * ptPerUnit;
  expect(sopranoGapPt).toBeGreaterThanOrEqual(mixStaffDist * ptPerUnit);
  expect(Math.abs(sopranoGapPt - altoGapPt)).toBeLessThan(2);
});

it.each(["D-major fixture", "jasmine-flower"])("exports every pitched note and overlays only SATB in %s", (name) => {
  const doc = regressionScore(name);
  const result = layoutChoirPages({ doc, widthPt: 375, heightPt: 530, solfegeMode: "fixed" });
  const targets = result.noteHitTargets.flat();
  expect(targets).toHaveLength(doc.songs[0]!.parts.flatMap(pitched).length);
  for (const part of doc.songs[0]!.parts) {
    const own = targets.filter((hit) => hit.partId === part.id);
    expect(own).toHaveLength(pitched(part).length);
    expect(own.filter((hit) => hit.jpXPt !== undefined)).toHaveLength(part.id === "Pno" ? 0 : own.length);
    expect(own.every((hit) => hit.isPiano === (part.id === "Pno"))).toBe(true);
  }
  for (const [pageIndex, hits] of result.noteHitTargets.entries()) {
    const page = result.pages[pageIndex]!;
    const renderedDigits = page.root.children.flatMap((system) => {
      const digits = system.children.flatMap((measure) => measure.children
        .filter((row) => row.classes.has("jianpu-row"))
        .flatMap((row) => row.children.filter((col) => col.classes.has("jianpu-column"))));
      return digits.filter((col) => (col.data as { src?: Note }).src?.pitch).map((col) => {
        const digit = col.children.find((it) => it.classes.has("jianpu-digit"))!;
        const local = inkBounds(digit);
        const at = col.pos(system);
        const k = system.matrix.scaleY;
        return [
          (system.x + (at.x + local.left + local.width / 2) * k) * page.geometry.ptPerUnit,
          (system.y + (at.y + local.top + local.height / 2) * k) * page.geometry.ptPerUnit,
        ];
      });
    });
    expect(renderedDigits).toHaveLength(hits.filter((hit) => hit.jpXPt !== undefined).length);
    for (const [x, y] of renderedDigits) {
      expect(hits.some((h) => h.jpXPt !== undefined && x! > h.jpXPt && x! < h.jpXPt + h.jpWPt! &&
        y! > h.jpYPt! && y! < h.jpYPt! + h.jpHPt!)).toBe(true);
    }
    for (const hit of hits) {
      expect(hit.pageNo).toBe(page.pageNo);
      for (const [x, y, w, h] of [
        [hit.xPt, hit.yPt, hit.wPt, hit.hPt],
        ...(hit.jpXPt === undefined ? [] : [[hit.jpXPt, hit.jpYPt!, hit.jpWPt!, hit.jpHPt!]]),
      ]) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(w).toBeGreaterThan(0);
        expect(h).toBeGreaterThan(0);
        expect(x + w).toBeLessThanOrEqual(page.widthPt);
        expect(y + h).toBeLessThanOrEqual(page.heightPt);
      }
    }
  }
  const [pitchName, midi, movableLabel, fixedLabel] = name === "D-major fixture"
    ? ["F♯4", 66, "3 (Mi)", "♯4 (♯Fa)"]
    : ["B♭4", 70, "4 (Fa)", "♭7 (♭Si)"];
  expect(targets).toContainEqual(expect.objectContaining({ pitchName, midi, movableLabel, fixedLabel }));
});

it("keeps the original part index after focusing and excludes piano even in an explicit overlay list", () => {
  const doc = publicScore("jasmine-flower");
  const piano = layoutChoirPages({ doc, jianpuParts: [4], widthPt: 375 });
  expect(piano.noteHitTargets.flat().filter((hit) => hit.jpXPt !== undefined)).toHaveLength(0);
  const focused = layoutChoirPages({ doc, focusPartIndices: [2, 4], showPiano: false, widthPt: 375 });
  expect(focused.score.parts.map((p) => p.pid)).toEqual(["T"]);
  expect(focused.noteHitTargets.flat().map((hit) => hit.partIndex)).toEqual(pitched(doc.songs[0]!.parts[2]!).map(() => 2));
});

it("reserves ink clearance for chromatic sixteenths, dots, lyrics and sustain strokes", () => {
  const notes = Array.from({ length: 12 }, (_, i) => `<note><pitch><step>F</step><alter>${i % 2}</alter><octave>4</octave></pitch>
  <duration>${i % 2 ? 3 : 2}</duration><type>16th</type>${i % 2 ? "<dot/>" : ""}
  <lyric><text>${i === 3 ? "Alleluia" : "la"}</text></lyric></note>`).join("");
  const doc = loadScoreDoc(`<score-partwise><part-list><score-part id="S"><part-name>S</part-name></score-part></part-list>
  <part id="S"><measure number="1"><attributes><divisions>8</divisions><key><fifths>2</fifths></key></attributes>${notes}
  <note><pitch><step>F</step><octave>4</octave></pitch><duration>16</duration><type>half</type></note>
  <note><pitch><step>F</step><alter>1</alter><octave>4</octave></pitch><duration>2</duration><type>16th</type></note>
  </measure></part></score-partwise>`);
  const result = layoutChoirPages({ doc, widthPt: 375, solfegeMode: "fixed" });
  expect(result.noteHitTargets[0]).toHaveLength(14);
  expect(result.overlaps).toEqual([]);
  expect(checkJianpuOverlaps(result.pages, 0.25)).toEqual([]);

  const system = result.pages[0]!.root.children.find((it) => it.classes.has("staff-system"))!;
  const row = system.children.flatMap((m) => m.children).find((it) => it.classes.has("jianpu-row"))!;
  const [first, second] = row.children.filter((it) => it.classes.has("jianpu-column"));
  const before = inkBounds(first!);
  const after = inkBounds(second!);
  second!.x += before.right - after.left - 1;
  expect(checkJianpuOverlaps(result.pages)).toContainEqual(expect.objectContaining({
    previousId: first!.ident!.kind === "note" && first!.ident.id,
    nextId: second!.ident!.kind === "note" && second!.ident.id,
    gapPt: expect.closeTo(-system.matrix.scaleY * result.scaling, 8),
  }));
});

const xmlPart = (measures: string) => loadScoreDoc(
  '<score-partwise><part-list><score-part id="S"><part-name>Choir</part-name></score-part></part-list>' +
  '<part id="S">' + measures + '</part></score-partwise>',
);
const xmlNote = (step: string, alter: number, octave = 4, tie = "", grace = false, staff = 1) =>
  '<note>' + (grace ? '<grace/>' : '') + '<pitch><step>' + step + '</step><alter>' + alter +
  '</alter><octave>' + octave + '</octave></pitch>' + (grace ? '' : '<duration>1</duration>') +
  (tie ? '<tie type="' + tie + '"/>' : '') + '<type>' + (grace ? 'eighth' : 'quarter') +
  '</type><staff>' + staff + '</staff></note>';
const xmlKey = (fifths: number) => '<key><fifths>' + fifths + '</fifths><mode>major</mode></key>';

it.each<SolfegeMode>(["movable", "fixed"])("keeps cross-bar tie stops out of accidental carry in %s do", (solfege) => {
  const part = xmlPart('<measure number="1"><attributes><divisions>1</divisions>' + xmlKey(0) +
    '</attributes>' + xmlNote("F", 1, 4, "start") + '</measure><measure number="2">' +
    xmlNote("F", 1, 4, "stop") + xmlNote("F", 1, 4, "start") + xmlNote("F", 1, 4, "stop") +
    xmlNote("F", 0) + '</measure>').songs[0]!.parts[0]!;
  assignDegrees(part, { solfege });
  expect(pitched(part).map((n) => [n.degree!.number, n.degree!.accidental])).toEqual([
    [4, "sharp"], [4, undefined], [4, "sharp"], [4, undefined], [4, "natural"],
  ]);
  const sameBar = xmlPart('<measure number="1"><attributes><divisions>1</divisions>' + xmlKey(0) +
    '</attributes>' + xmlNote("F", 1, 4, "start") + xmlNote("F", 0, 5) +
    xmlNote("F", 1, 4, "stop") + xmlNote("F", 1) + '</measure>').songs[0]!.parts[0]!;
  assignDegrees(sameBar, { solfege });
  expect(pitched(sameBar).map((n) => n.degree!.accidental)).toEqual(["sharp", "natural", "sharp", undefined]);
});

it.each<SolfegeMode>(["movable", "fixed"])("paints both double-accidental glyphs in %s do", (solfegeMode) => {
  const doc = xmlPart('<measure number="1"><attributes><divisions>1</divisions>' + xmlKey(0) +
    '</attributes>' + xmlNote("F", 2) + xmlNote("E", -2) + '</measure>');
  const { pages } = layoutChoirPages({ doc, solfegeMode });
  const columns = pages[0]!.root.children.flatMap((sys) => sys.children).flatMap((m) => m.children)
    .filter((row) => row.classes.has("jianpu-row"))
    .flatMap((row) => row.children.filter((col) => col.classes.has("jianpu-column")));
  const marks = columns.map((col) => col.children.filter((item) => item instanceof TextFrame && /Bravura/.test(item.font.family))
    .map((item) => (item as TextFrame).text));
  const options = new MixedOptions(createWechatMetaData());
  const digit = { font: options.mixFont, text: "4", x: 0, y: 0 };
  const expected = (["double-sharp", "double-flat"] as const).map((kind) =>
    [(new AccidentalGlyph(kind, digit, { music: options.musicFont, color: 0, meta: options.meta,
      kind: options.accidentalStyle, scale: options.accidentalScale }).item as TextFrame).text]);
  expect(marks).toEqual(expected);
  expect(expected[0]).not.toEqual(expected[1]);
});

it("applies mid-bar key and treble-8 changes by beat and carries them into the next bar", () => {
  const doc = xmlPart('<measure number="1"><attributes><divisions>1</divisions>' + xmlKey(2) +
    '</attributes>' + xmlNote("F", 1) + '<attributes>' + xmlKey(1) +
    '<clef><sign>G</sign><line>2</line><clef-octave-change>-1</clef-octave-change></clef></attributes>' +
    xmlNote("F", 1) + '<backup><duration>2</duration></backup>' + xmlNote("F", 1).replace('<type>', '<voice>2</voice><type>') +
    '</measure><measure number="2">' + xmlNote("F", 1) + '</measure>');
  for (const solfege of ["movable", "fixed"] as const) {
    const part = applySolfegeMode(doc, solfege).songs[0]!.parts[0]!;
    expect(pitched(part).map(({ degree }) => [degree!.number, degree!.octaveShift])).toEqual(solfege === "movable"
      // G major's unmarked 7 is F♯5. F♯4 first gets -1, then treble-8 adds one.
      ? [[3, 0], [7, 0], [3, 0], [7, 0]]
      : [[4, 0], [4, 1], [4, 0], [4, 1]]);
  }
  const hits = layoutChoirPages({ doc, solfegeMode: "movable" }).noteHitTargets.flat();
  // Hit targets are emitted in layout order, with both simultaneous notes first.
  expect(hits.map(({ measureNumber, movableLabel, midi }) => [measureNumber, movableLabel, midi])).toEqual([
    ["1", "3 (Mi)", 66], ["1", "3 (Mi)", 66], ["1", "7 (Si)", 66], ["2", "7 (Si)", 66],
  ]);
  const noOctaveClef = structuredClone(doc);
  delete noOctaveClef.songs[0]!.parts[0]!.measures[0]!.laterAttrs![0]!.attrs.clefs;
  expect(pitched(applySolfegeMode(noOctaveClef, "movable").songs[0]!.parts[0]!).map(({ degree }) => degree!.octaveShift))
    .toEqual([0, -1, 0, -1]);
});

it.each(["element anchor", "explicit onset"])("matches note-hit and rehearsal MIDI for mid-bar transpose with %s", (anchor) => {
  const g = xmlNote("G", 0);
  const transpose = '<attributes><transpose><chromatic>-2</chromatic></transpose></attributes>';
  const soprano = anchor === "element anchor" ? g + transpose + g : g + g + '<backup><duration>1</duration></backup>' + transpose;
  const doc = loadScoreDoc('<score-partwise><part-list>' +
    ROLES.map((role) => `<score-part id="${role}"><part-name>${role}</part-name></score-part>`).join("") +
    '</part-list>' + ROLES.map((role) => `<part id="${role}"><measure number="1">` +
      '<attributes><divisions>1</divisions></attributes>' + (role === "S" ? soprano : g + g) +
      '</measure><measure number="2">' + g + '</measure></part>').join("") + '</score-partwise>');
  const hits = layoutChoirPages({ doc }).noteHitTargets.flat().filter((hit) => hit.partId === "S");
  const plan = compilePerformance(doc, "mid-bar-transpose", { role: "S" });
  expect(hits.map((hit) => hit.midi)).toEqual([67, 65, 65]);
  expect(plan.notes.map((note) => note.pitch)).toEqual(hits.map((hit) => hit.midi));
});

it("preserves and draws mid-bar clef and key changes after SATB projection", () => {
  const clef = (staff: number, sign: string, line: number, octave = "") =>
    `<clef number="${staff}"><sign>${sign}</sign><line>${line}</line>${octave}</clef>`;
  const voice2 = (note: string) => note.replace("<type>", "<voice>2</voice><type>");
  const g = xmlNote("G", 0), b = xmlNote("B", 0, 3, "", false, 2);
  const backup = '<backup><duration>2</duration></backup>';
  const doc = xmlPart('<measure number="1"><attributes><divisions>1</divisions><staves>2</staves>' +
    xmlKey(0) + clef(1, "G", 2) + clef(2, "G", 2) + '</attributes>' + g + '<attributes>' + xmlKey(-1) +
    clef(1, "G", 2, "<clef-octave-change>-1</clef-octave-change>") + clef(2, "F", 4) + '</attributes>' + g +
    backup + '<forward><duration>1</duration></forward>' + voice2(g) + backup + b + b + backup + voice2(b) +
    '</measure><measure number="2">' + g + '<backup><duration>1</duration></backup>' + voice2(g) +
    '<backup><duration>1</duration></backup>' + b + '<backup><duration>1</duration></backup>' + voice2(b) + '</measure>');
  const revision = "mid-bar-clefs";
  const bindings = ROLES.map((role, i) => ({ role, name: role, partId: "S", staff: i < 2 ? 1 : 2, voice: i % 2 + 1, confirmed: true }));
  const projection = projectChoir(doc, { version: 1, revision, bindings }, revision);
  expect(projection.issues).toEqual([]);
  const projected = projection.doc!;
  const original = layoutChoirPages({ doc, view: "staff" });
  const layout = layoutChoirPages({ doc: projected, view: "staff" });
  const lines = (part: (typeof layout.score.parts)[number], staff: number, voice: number) =>
    part.measures.flatMap((m) => m.chords.filter((ch) => ch.src.voice === voice)
      .flatMap((ch) => ch.notes.filter((n) => n.staff === staff && n.src?.pitch).map((n) => n.line())));
  const expected = [[-6, 1, 1], [1, 1], [-11, 1, 1], [-11, 1]];
  for (const [i, binding] of bindings.entries()) {
    const sourceLines = lines(original.score.parts[0]!, binding.staff - 1, binding.voice);
    expect(sourceLines).toEqual(expected[i]);
    expect(lines(layout.score.parts[i]!, 0, 1)).toEqual(sourceLines);
  }
  expect(projected.songs[0]!.parts.map((p) => p.measures[0]!.laterAttrs![0])).toEqual(
    [1, 0, 1, 1].map((afterElements, i) => ({ afterElements, onset: 1, attrs: {
      key: { fifths: -1, mode: "major" }, clefs: [i < 2
        ? { staff: 1, sign: "G", line: 2, octaveChange: -1 }
        : { staff: 1, sign: "F", line: 4 }],
    } })));

  // Older projections used onset alone. This includes a lane with no later onset in the bar.
  const onsetOnly = structuredClone(projected);
  for (const part of onsetOnly.songs[0]!.parts) part.measures[0]!.laterAttrs![0]!.afterElements = 0;
  const legacy = layoutChoirPages({ doc: onsetOnly, view: "staff" });
  expect(legacy.score.parts.map((p) => lines(p, 0, 1))).toEqual(expected);

  const glyphs = (item: PageItem): string[] => item instanceof TextFrame
    ? [item.text] : item.children.flatMap(glyphs);
  const systems = layout.pages.flatMap((page) => page.root.children.filter((item) => item.classes.has(STAFF_SYSTEM)));
  expect(systems).toHaveLength(1);
  const rendered = glyphs(systems[0]!);
  expect(rendered.filter((glyph) => glyph === GlyphCodes.gClef8vb)).toHaveLength(2);
  expect(rendered.filter((glyph) => glyph === GlyphCodes.fClef)).toHaveLength(2);
  expect(rendered.filter((glyph) => glyph === GlyphCodes.accidentalFlat)).toHaveLength(4);
});

it("keeps both vocal staves visible with an explicit empty piano list", () => {
  const doc = xmlPart('<measure number="1"><attributes><divisions>1</divisions><staves>2</staves></attributes>' +
    xmlNote("C", 0) + '<backup><duration>1</duration></backup>' + xmlNote("C", 0, 3, "", false, 2) + '</measure>');
  const layout = layoutChoirPages({ doc, showPiano: false, pianoPartIds: [] });
  expect(layout.score.parts.map((p) => p.pid)).toEqual(["S"]);
  expect(layout.noteHitTargets.flat().map(({ staffIndex, isPiano }) => [staffIndex, isPiano])).toEqual([[0, false], [1, false]]);
  expect(layoutChoirPages({ doc }).noteHitTargets.flat().every((hit) => hit.isPiano)).toBe(true);
});

it("reserves 280 pt fixed-do header clearance and detects collisions with the meter and first column", () => {
  const doc = xmlPart('<measure number="1"><attributes><divisions>1</divisions>' + xmlKey(6) +
    '<time><beats>12</beats><beat-type>8</beat-type></time></attributes>' + xmlNote("F", 0) + '</measure>');
  const layout = layoutChoirPages({ doc, solfegeMode: "fixed", widthPt: 280 });
  expect(checkJianpuOverlaps(layout.pages, 0.25)).toEqual([]);
  const row = layout.pages[0]!.root.children.flatMap((s) => s.children).flatMap((m) => m.children)
    .find((item) => item.classes.has("jianpu-row"))!;
  const header = row.children.find((item) => item.classes.has("jianpu-key"))! as TextFrame;
  expect(header.text).toBe("1=C [F#]");
  header.x += 160;
  expect(checkJianpuOverlaps(layout.pages).map((overlap) => overlap.kind)).toEqual(
    expect.arrayContaining(["key-time", "key-column"]));
});

it.each([280, 320, 375, 595.28])("clears fixed-do grace columns at %s pt", (widthPt) => {
  const doc = xmlPart('<measure number="1"><attributes><divisions>1</divisions>' + xmlKey(0) + '</attributes>' +
    xmlNote("F", 2, 5, "", true) + xmlNote("F", -2, 5, "", true) + xmlNote("F", 0, 4, "", true) +
    xmlNote("G", 0) + xmlNote("F", 2) + '</measure>');
  const layout = layoutChoirPages({ doc, solfegeMode: "fixed", widthPt });
  expect(layout.noteHitTargets.flat().filter((hit) => hit.jpWPt !== undefined)).toHaveLength(5);
  expect(layout.jianpuOverlaps).toEqual([]);
  expect(checkJianpuOverlaps(layout.pages, 0.25)).toEqual([]);
});
