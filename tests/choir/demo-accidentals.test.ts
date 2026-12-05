import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { loadScoreDoc } from "../../src/model/fromxml";
import { attrsAt, StaffAccidentalCarry } from "../../src/model/jianpu";

const jasmine = readFileSync(new URL("../../public/choir/jasmine-flower.musicxml", import.meta.url), "utf8");
const chromaticNotes = [1, 1, 0, 1].map((alter, i) =>
  `<note><pitch><step>G</step><alter>${alter}</alter><octave>4</octave></pitch><duration>1</duration>`
  + (i === 1 ? "" : `<accidental>${alter ? "sharp" : "natural"}</accidental>`) + "</note>").join("");
const chromaticMeasures = Array.from({ length: 5 }, (_, i) =>
  `<measure number="${i + 1}">` + (i === 0 ? "<attributes><divisions>1</divisions><key><fifths>2</fifths></key></attributes>" : "")
  + chromaticNotes + "</measure>").join("");
const chromatic = '<score-partwise><part-list><score-part id="S"><part-name>S</part-name></score-part></part-list>'
  + '<part id="S">' + chromaticMeasures + "</part></score-partwise>";

for (const [name, xml, required] of [["D-major chromatic fixture", chromatic, 15], ["Jasmine Flower", jasmine, 0]] as const) {
  test(`${name} prints every accidental required by the staff carry rule`, () => {
    const doc = loadScoreDoc(xml);
    let count = 0;
    for (const part of doc.songs[0]!.parts) {
      for (const [index, measure] of part.measures.entries()) {
        const carries = new Map<number, StaffAccidentalCarry>();
        const chords = measure.elements.filter((element) => element.kind === "chord")
          .sort((a, b) => (a.onset ?? 0) - (b.onset ?? 0));
        for (const chord of chords) {
          let carry = carries.get(chord.staff);
          if (!carry) {
            carry = new StaffAccidentalCarry(attrsAt(part, chord.staff, index).key.fifths);
            carries.set(chord.staff, carry);
          }
          for (const note of chord.notes) {
            if (!note.pitch) continue;
            const accidental = carry.mark(note.pitch, note.tie?.stop);
            if (!accidental) continue;
            count++;
            const { step, octave } = note.pitch;
            expect.soft(note.accidental, `${part.id} m${index + 1} staff ${chord.staff} ${step}${octave}`).toBe(accidental);
          }
        }
      }
    }
    expect(count).toBe(required);
  });
}
