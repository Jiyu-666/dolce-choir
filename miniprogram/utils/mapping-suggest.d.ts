import type { ChoirRole, Lane } from "../../src/choir/mapping";
import type { ScoreDoc } from "../../src/model/doc";

export function suggestBindings(doc: ScoreDoc): {
  suggestions: { role: ChoirRole; lane: Lane | null; reason: string }[];
  excludedLanes: Lane[];
  divisiLanes: Lane[];
  pianoPartIds: string[];
};
export function roleOfPartName(name: string): ChoirRole | null;
export function isPianoName(name: string): boolean;
