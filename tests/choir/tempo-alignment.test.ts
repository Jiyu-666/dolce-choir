import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { compilePerformance } from "../../src/choir/performance";
import { enumerateLanes, projectChoir, type ChoirMapping } from "../../src/choir/mapping";
import { loadScoreDoc } from "../../src/model/fromxml";
import { tempoEventsOfDoc } from "../../src/model/playdoc";
import { TempoClock } from "../../src/score/tempo";

function buildMultiTempoXml(opts: {
  initialTempo?: boolean;
  includePianoPart?: boolean;
  tempoOnPianoOnly?: boolean;
  timeChanges?: boolean;
  includeWordsFermata?: boolean;
} = {}): string {
  const initialTempo = opts.initialTempo !== false;
  const includePiano = !!opts.includePianoPart;
  const tempoOnPianoOnly = !!opts.tempoOnPianoOnly && includePiano;
  const timeChanges = !!opts.timeChanges;
  const includeWordsFermata = !!opts.includeWordsFermata;

  const partList: string[] = [];
  if (includePiano) {
    partList.push(`<score-part id="P_PIANO"><part-name>Piano</part-name></score-part>`);
  }
  for (const id of ["P_S", "P_A", "P_T", "P_B"]) {
    partList.push(`<score-part id="${id}"><part-name>${id}</part-name></score-part>`);
  }

  const makeRestMeasure = (
    num: number,
    beats: number,
    beatType: number,
    tempoDir: string,
    includeAttr: boolean,
  ): string => {
    const attrs = includeAttr
      ? `<attributes><divisions>2</divisions>${num === 1 ? `<key><fifths>0</fifths></key>` : ""}<time><beats>${beats}</beats><beat-type>${beatType}</beat-type></time></attributes>`
      : "";
    const dur = Math.round((beats * 4 / beatType) * 2);
    return `<measure number="${num}">${attrs}${tempoDir}<note><rest/><duration>${dur}</duration></note></measure>`;
  };

  const makeVocalNoteMeasure = (
    num: number,
    step: string,
    octave: number,
    beats: number,
    beatType: number,
    tempoDir: string,
    includeAttr: boolean,
    withRitFermata = false,
  ): string => {
    const attrs = includeAttr
      ? `<attributes><divisions>2</divisions>${num === 1 ? `<key><fifths>0</fifths></key>` : ""}<time><beats>${beats}</beats><beat-type>${beatType}</beat-type></time></attributes>`
      : "";
    const dur = Math.round((beats * 4 / beatType) * 2);
    const words = withRitFermata ? `<direction><direction-type><words>rit.</words></direction-type></direction>` : "";
    const fermata = withRitFermata ? `<notations><fermata/></notations>` : "";
    return `<measure number="${num}">${attrs}${tempoDir}${words}<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>${dur}</duration>${fermata}</note></measure>`;
  };

  const tempoDirAt = (m: number, onThisPart: boolean): string => {
    if (!onThisPart) return "";
    if (m === 1 && initialTempo) return `<sound tempo="90"/>`;
    if (m === 5) return `<sound tempo="69"/>`;
    if (m === 9) return `<direction><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>108</per-minute></metronome></direction-type><sound tempo="108"/></direction>`;
    return "";
  };

  const partsXml: string[] = [];
  const allParts = includePiano
    ? [{ id: "P_PIANO", isPiano: true }, { id: "P_S", step: "C", oct: 5 }, { id: "P_A", step: "G", oct: 4 }, { id: "P_T", step: "E", oct: 4 }, { id: "P_B", step: "C", oct: 3 }]
    : [{ id: "P_S", step: "C", oct: 5 }, { id: "P_A", step: "G", oct: 4 }, { id: "P_T", step: "E", oct: 4 }, { id: "P_B", step: "C", oct: 3 }];

  for (const p of allParts) {
    const measures: string[] = [];
    for (let m = 1; m <= 10; m++) {
      const beats = timeChanges ? (m >= 5 && m <= 8 ? 6 : m >= 9 ? 2 : 4) : 4;
      const beatType = timeChanges ? (m >= 5 && m <= 8 ? 8 : 4) : 4;
      const includeAttr = m === 1 || (timeChanges && (m === 5 || m === 9));
      const putTempoHere = p.isPiano
        ? true
        : (!tempoOnPianoOnly && p.id === "P_S");
      const tDir = tempoDirAt(m, putTempoHere);
      if (!p.isPiano && m <= 4) {
        measures.push(makeRestMeasure(m, beats, beatType, tDir, includeAttr));
      } else {
        const step = p.isPiano ? "C" : p.step!;
        const oct = p.isPiano ? 4 : p.oct!;
        measures.push(
          makeVocalNoteMeasure(m, step, oct, beats, beatType, tDir, includeAttr, includeWordsFermata && m === 8),
        );
      }
    }
    partsXml.push(`<part id="${p.id}">${measures.join("")}</part>`);
  }

  return `<score-partwise version="3.1"><work><work-title>Multi Tempo Choir</work-title></work><part-list>${partList.join("")}</part-list>${partsXml.join("")}</score-partwise>`;
}

function satbMappingFor(xml: string, revision: string): ChoirMapping {
  const doc = loadScoreDoc(xml);
  const lanes = enumerateLanes(doc);
  const roleMap: Record<string, "S" | "A" | "T" | "B"> = {
    P_S: "S",
    P_A: "A",
    P_T: "T",
    P_B: "B",
  };
  const bindings = (["P_S", "P_A", "P_T", "P_B"] as const).map((partId) => {
    const lane = lanes.find((l) => l.partId === partId)!;
    return { ...lane, role: roleMap[partId], name: roleMap[partId], confirmed: true };
  });
  return { version: 1, revision, bindings };
}

it("aligns multi-tempo (90 -> 69 -> 108) with 4-bar piano intro rests and rit./fermata across speeds 0.5..1.5", () => {
  const xml = buildMultiTempoXml({ initialTempo: true, includeWordsFermata: true });
  const rev = "rev-multi-1";
  const src = loadScoreDoc(xml);
  const proj = projectChoir(src, satbMappingFor(xml, rev), rev);
  expect(proj.doc).not.toBeNull();

  // Exact hand-calculated nominal durations (in quarter notes):
  // m.1-4: 16 beats @ 90 BPM = 16 * 60 / 90 = 10.6666666667 s
  // m.5-8: 16 beats @ 69 BPM = 16 * 60 / 69 = 13.9130434783 s  (m.5 starts at 10.6666666667 s)
  // m.9-10: 8 beats @ 108 BPM = 8 * 60 / 108 = 4.4444444444 s  (m.9 starts at 24.5797101449 s)
  // Total nominal = 29.0241545894 s (rit./fermata do NOT invent extra duration!)
  const nomM5 = 16 * 60 / 90;
  const nomM9 = nomM5 + 16 * 60 / 69;
  const nomTotal = nomM9 + 8 * 60 / 108;

  for (const speed of [0.5, 0.75, 1, 1.25, 1.5]) {
    const plan = compilePerformance(proj.doc!, rev, { role: "S", speed });
    expect(plan.assumedInitialTempo).toBe(false);
    expect(plan.tempos).toEqual([
      { t: 0, bpm: 90 },
      { t: 16, bpm: 69 },
      { t: 32, bpm: 108 },
    ]);
    expect(plan.measures[4]!.startSeconds).toBeCloseTo(nomM5 / speed, 9);
    expect(plan.measures[8]!.startSeconds).toBeCloseTo(nomM9 / speed, 9);
    expect(plan.durationSeconds).toBeCloseTo(nomTotal / speed, 9);
    expect(plan.rests).toEqual([{ startSeconds: 0, endSeconds: plan.measures[4]!.startSeconds }]);
    expect(plan.notes[0]!.startSeconds).toBeCloseTo(nomM5 / speed, 9);
    expect(plan.notes[4]!.startSeconds).toBeCloseTo(nomM9 / speed, 9);
    expect(plan.clicks[16]!.seconds).toBeCloseTo(nomM5 / speed, 9);
    expect(plan.clicks[32]!.seconds).toBeCloseTo(nomM9 / speed, 9);

    const clock = new TempoClock(plan.tempos, speed);
    expect(clock.secondsAt(40)).toBeCloseTo(plan.durationSeconds, 9);
  }
});

it("handles missing initial tempo (assumed 90) followed by mid-song 69 -> 108 across speeds", () => {
  const xml = buildMultiTempoXml({ initialTempo: false });
  const rev = "rev-no-init";
  const proj = projectChoir(loadScoreDoc(xml), satbMappingFor(xml, rev), rev);
  expect(proj.doc).not.toBeNull();

  const plan = compilePerformance(proj.doc!, rev, { role: "S", speed: 1.25 });
  expect(plan.assumedInitialTempo).toBe(true);
  expect(plan.tempos).toEqual([
    { t: 0, bpm: 90 },
    { t: 16, bpm: 69 },
    { t: 32, bpm: 108 },
  ]);
  expect(plan.measures[0]!.assumedTempo).toBe(true);
  expect(plan.measures[4]!.assumedTempo).toBe(false);
  const expectedDur = (16 * 60 / 90 + 16 * 60 / 69 + 8 * 60 / 108) / 1.25;
  expect(plan.durationSeconds).toBeCloseTo(expectedDur, 9);
});

it("aligns combined time-signature changes (4/4 -> 6/8 -> 2/4) and tempo changes (90 -> 69 -> 108)", () => {
  const xml = buildMultiTempoXml({ initialTempo: true, timeChanges: true });
  const rev = "rev-timesig";
  const proj = projectChoir(loadScoreDoc(xml), satbMappingFor(xml, rev), rev);
  expect(proj.doc).not.toBeNull();

  // m.1-4: 4 * 4 = 16 quarters @ 90 BPM
  // m.5-8: 4 * 3 = 12 quarters (6/8, 2 compound beats per bar = 8 clicks) @ 69 BPM
  // m.9-10: 2 * 2 = 4 quarters (2/4, 2 beats per bar = 4 clicks) @ 108 BPM
  const nomM5 = 16 * 60 / 90;
  const nomM9 = nomM5 + 12 * 60 / 69;
  const nomTotal = nomM9 + 4 * 60 / 108;

  for (const speed of [0.5, 1, 1.5]) {
    const plan = compilePerformance(proj.doc!, rev, { role: "S", speed });
    expect(plan.durationBeats).toBe(32);
    expect(plan.clicks.length).toBe(16 + 8 + 4);
    expect(plan.measures[4]!.time).toEqual({ beats: 6, beatType: 8 });
    expect(plan.measures[8]!.time).toEqual({ beats: 2, beatType: 4 });
    expect(plan.measures[4]!.startSeconds).toBeCloseTo(nomM5 / speed, 9);
    expect(plan.measures[8]!.startSeconds).toBeCloseTo(nomM9 / speed, 9);
    expect(plan.durationSeconds).toBeCloseTo(nomTotal / speed, 9);
    // 6/8 clicks are spaced 1.5 quarter notes apart: at 69*speed BPM, 1.5 * 60 / (69*speed)
    expect(plan.clicks[17]!.seconds - plan.clicks[16]!.seconds).toBeCloseTo((1.5 * 60 / 69) / speed, 9);
    expect(plan.clicks[16]!.down).toBe(true);
    expect(plan.clicks[17]!.down).toBe(false);
    expect(plan.clicks[24]!.down).toBe(true);
  }
});

it("reads tempo from unmapped P1 on real fixture 雨后轻风有香.musicxml when present", () => {
  const fixturePath = path.join(process.cwd(), "testdata", "choir", "雨后轻风有香.musicxml");
  if (!existsSync(fixturePath)) return;
  const xml = readFileSync(fixturePath, "utf8");
  const doc = loadScoreDoc(xml);
  const events = tempoEventsOfDoc(doc.songs[0]!);
  expect(events.length).toBeGreaterThan(0);
  expect(events[0]).toEqual({ measure: 0, beat: 0, bpm: 82 });
});
