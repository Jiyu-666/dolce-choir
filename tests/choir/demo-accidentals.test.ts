import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { loadScoreDoc } from "../../src/model/fromxml";
import { attrsAt, StaffAccidentalCarry } from "../../src/model/jianpu";

for (const [file, required] of [["ave-verum", 15], ["jasmine-flower", 0]] as const) {
  test(`${file} prints every accidental required by the staff carry rule`, () => {
    const xml = readFileSync(new URL(`../../public/choir/${file}.musicxml`, import.meta.url), "utf8");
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
