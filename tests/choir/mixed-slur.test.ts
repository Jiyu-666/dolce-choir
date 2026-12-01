import { describe, expect, test } from "vitest";
import { loadScoreDoc } from "../../src/model/fromxml";
import {
  Notation,
  Sys,
  Tied,
  fGe,
  fLt,
  slurEnds,
  tiedEnds,
} from "../../src/mixed/model";
import { layoutChoirPages } from "../../src/wechat/entries/layout";

function buildMultiSystemXml(middleRestOnly = false): string {
  const attrs = `<attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>`;
  const noteXml = (step: string, oct: number, extra = "") =>
    `<note><pitch><step>${step}</step><octave>${oct}</octave></pitch><duration>4</duration><voice>1</voice><type>whole</type>${extra}</note>`;
  const restXml = `<note><rest/><duration>4</duration><voice>1</voice><type>whole</type></note>`;

  const m1 = `<measure number="1">${attrs}${noteXml("C", 5, `<notations><slur type="start" number="1"/></notations>`)}</measure>`;
  const m2 = `<measure number="2">${noteXml("D", 5)}</measure>`;
  const m3 = `<measure number="3">${middleRestOnly ? restXml : noteXml("E", 5)}</measure>`;
  const m4 = `<measure number="4">${noteXml("F", 5)}</measure>`;
  const m5 = `<measure number="5">${noteXml("G", 5, `<notations><slur type="stop" number="1"/></notations>`)}</measure>`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list>
    <score-part id="P1"><part-name>Soprano</part-name></score-part>
  </part-list>
  <part id="P1">${m1}${m2}${m3}${m4}${m5}</part>
</score-partwise>`;
}

describe("multi-system slurEnds and tiedEnds (src/mixed/model.ts)", () => {
  for (const view of ["staff", "mixed"] as const) {
    test(`handles >=3-system slurs in ${view} view without null crash`, () => {
      const doc = loadScoreDoc(buildMultiSystemXml(false));
      const res = layoutChoirPages({
        doc,
        view,
        widthPt: 150,
        heightPt: 842,
        staffSizeMm: 7,
      });

      expect(res.score.systems.length).toBeGreaterThanOrEqual(3);
      const part = res.score.parts[0]!;
      expect(part.slurs.length).toBe(1);
      const slur = part.slurs[0]!;

      let middleSystems = 0;
      for (const sys of res.score.systems) {
        const begin = sys.beginTick();
        const end = sys.endTick();
        const isMiddle = fLt(slur.startTick, begin) && fGe(slur.endTick, end);
        if (isMiddle) middleSystems++;

        const normalEnds = slurEnds(sys, res.score.options, slur, Notation.Normal);
        const jpEnds = slurEnds(sys, res.score.options, slur, Notation.JianPu);
        expect(normalEnds).not.toBeNull();
        expect(jpEnds).not.toBeNull();
        for (const e of [normalEnds!, jpEnds!]) {
          expect(Number.isFinite(e.plx)).toBe(true);
          expect(Number.isFinite(e.ply)).toBe(true);
          expect(Number.isFinite(e.prx)).toBe(true);
          expect(Number.isFinite(e.pry)).toBe(true);
        }
        if (isMiddle) {
          const last = sys.measures[sys.measures.length - 1]!;
          expect(normalEnds!.plx).toBe(sys.measures[0]!.dataPos);
          expect(normalEnds!.prx).toBe(last.xpos() + last.dataEnd);
          expect(jpEnds!.plx).toBe(sys.measures[0]!.dataPos);
          expect(jpEnds!.prx).toBe(last.xpos() + last.dataEnd);
        }
      }
      expect(middleSystems).toBeGreaterThanOrEqual(1);
    });
  }

  test("handles rest-only middle system for multi-system slur (Normal and JianPu)", () => {
    const doc = loadScoreDoc(buildMultiSystemXml(true));
    const res = layoutChoirPages({
      doc,
      view: "mixed",
      widthPt: 150,
      heightPt: 842,
      staffSizeMm: 7,
    });

    expect(res.score.systems.length).toBeGreaterThanOrEqual(3);
    const part = res.score.parts[0]!;
    const slur = part.slurs[0]!;

    const restMiddleSys = res.score.systems.find((sys) => {
      const hasPrev = fLt(slur.startTick, sys.beginTick());
      const hasNext = fGe(slur.endTick, sys.endTick());
      if (!hasPrev || !hasNext) return false;
      return sys.measures.every((m) => {
        const md = part.measures[m.index];
        return md && md.chords.every((ch) => ch.rest);
      });
    });
    expect(restMiddleSys).toBeDefined();

    const nEnds = slurEnds(restMiddleSys!, res.score.options, slur, Notation.Normal);
    const jEnds = slurEnds(restMiddleSys!, res.score.options, slur, Notation.JianPu);
    expect(nEnds).not.toBeNull();
    expect(jEnds).not.toBeNull();
    expect(Number.isFinite(nEnds!.ply)).toBe(true);
    expect(Number.isFinite(jEnds!.ply)).toBe(true);
  });

  test("handles >=3-system tiedEnds across middle system (Normal, JianPu, Mixed, and empty sys)", () => {
    const doc = loadScoreDoc(buildMultiSystemXml(false));
    const res = layoutChoirPages({
      doc,
      view: "mixed",
      widthPt: 150,
      heightPt: 842,
      staffSizeMm: 7,
    });
    const systems = res.score.systems;
    expect(systems.length).toBeGreaterThanOrEqual(3);

    const part = res.score.parts[0]!;
    const firstChord = part.measures[0]!.chords.find((c) => !c.rest)!;
    const lastMeasure = part.measures[part.measures.length - 1]!;
    const lastChord = lastMeasure.chords.find((c) => !c.rest)!;

    const tied = new Tied();
    tied.part = part;
    tied.startNote = firstChord.notes[0]!;
    tied.endNote = lastChord.notes[0]!;
    tied.startTick = firstChord.tick();
    tied.endTick = lastChord.tick();
    tied.yOffsetType = 1;

    const middleSys = systems.find(
      (s) => fLt(tied.startTick, s.beginTick()) && fGe(tied.endTick, s.endTick()),
    );
    expect(middleSys).toBeDefined();

    for (const nota of [Notation.Normal, Notation.JianPu, Notation.Mixed]) {
      const ends = tiedEnds(middleSys!, res.score.options, tied, nota);
      expect(ends).not.toBeNull();
      const last = middleSys!.measures[middleSys!.measures.length - 1]!;
      expect(ends!.plx).toBe(middleSys!.measures[0]!.dataPos);
      expect(ends!.prx).toBe(last.xpos() + last.dataEnd);
      expect(Number.isFinite(ends!.ply)).toBe(true);
      expect(Number.isFinite(ends!.pry)).toBe(true);
    }

    const emptySys = new Sys();
    expect(tiedEnds(emptySys, res.score.options, tied)).toBeNull();
    expect(slurEnds(emptySys, res.score.options, part.slurs[0]!)).toBeNull();
  });
});
