import type { ScoreDoc } from "../model/doc";
import { playSourceOfDoc } from "../model/playdoc";
import { buildTimeline, playTempo, type Timeline } from "../score/timeline";
import { TempoClock, type TempoPoint } from "../score/tempo";
import { ROLES, type ChoirRole } from "./mapping";
import { validateChoirControls } from "./musicgate";

export interface PerformanceOptions {
  role: ChoirRole;
  speed?: number;
  octave?: -1 | 0 | 1;
  /** Inclusive indices in the expanded measure-occurrence list; omitted means whole song. */
  fromOccurrence?: number;
  toOccurrence?: number;
}
export interface PerformancePlan {
  version: 1; revision: string; role: ChoirRole; speed: number; octave: number;
  durationBeats: number; durationSeconds: number; tempos: TempoPoint[];
  notes: { key: string; elementId: number | undefined; pitch: number; velocity: number; startBeat: number; endBeat: number; startSeconds: number; endSeconds: number }[];
  anchors: { elementId: number | undefined; pass: number; occurrence: number; seconds: number }[];
  measures: { measure: number; occurrence: number; pass: number; startBeat: number; endBeat: number; time: { beats: number; beatType: number }; startSeconds: number; endSeconds: number; assumedTempo?: boolean }[];
  clicks: { seconds: number; down: boolean }[];
  rests: { startSeconds: number; endSeconds: number }[];
  assumedInitialTempo: boolean;
}
export type AccompanimentOptions = Pick<PerformanceOptions, "speed" | "fromOccurrence" | "toOccurrence">;
export interface AccompanimentPlan {
  revision: string;
  speed: number;
  durationSeconds: number;
  notes: {
    partId: string; staff: number; voice: number; pitch: number; velocity: number;
    startSeconds: number; endSeconds: number;
  }[];
}

function timelineWindow(timeline: Timeline, options: AccompanimentOptions) {
  const speed = options.speed ?? 1;
  if (!Number.isFinite(speed) || speed < .25 || speed > 3) throw new Error("Invalid practice settings");
  const first = options.fromOccurrence ?? 0, last = options.toOccurrence ?? timeline.occurrences.length - 1;
  if (!Number.isInteger(first) || !Number.isInteger(last) || first < 0 || last < first || !timeline.occurrences[last]) {
    throw new Error("Invalid practice measure range");
  }
  const from = timeline.occurrences[first].t0, to = timeline.occurrences[last].t1;
  const clock = new TempoClock(timeline.tempos, speed), origin = clock.secondsAt(from);
  const sec = (beat: number): number => clock.secondsAt(beat) - origin;
  return { speed, first, last, from, to, sec };
}

/** Play all pitches from the requested accompaniment parts on the source score's clock. */
export function compileAccompanimentPlan(
  sourceDoc: ScoreDoc, revision: string, partIds: readonly string[], options: AccompanimentOptions = {},
): AccompanimentPlan {
  const song = sourceDoc.songs[0];
  if (!song || sourceDoc.songs.length !== 1) throw new Error("Expected a single accompaniment score");
  validateChoirControls(song);
  const timeline = buildTimeline(playSourceOfDoc(song));
  const { speed, from, to, sec } = timelineWindow(timeline, options);
  const selected = new Set(partIds);
  const notes = timeline.notes.flatMap((note) => {
    const partId = song.parts[note.part].id;
    if (!selected.has(partId) || note.t1 <= from || note.t0 >= to || note.t1 <= note.t0) return [];
    return [{
      partId, staff: note.chord.staff ?? 1, voice: note.chord.voice ?? 1,
      pitch: note.pitch, velocity: note.velocity,
      startSeconds: sec(Math.max(note.t0, from)), endSeconds: sec(Math.min(note.t1, to)),
    }];
  }).sort((a, b) => a.startSeconds - b.startSeconds);
  return { revision, speed, durationSeconds: sec(to), notes };
}

/** Shared timeline is the sole source of repeats, ties, positions and numeric tempi. */
export function compilePerformance(doc: ScoreDoc, revision: string, options: PerformanceOptions, timingDoc?: ScoreDoc): PerformancePlan {
  const part = ROLES.indexOf(options.role), song = doc.songs[0];
  if (!song || doc.songs.length !== 1 || part < 0 || song.parts.length !== 4) throw new Error("Expected normalized SATB score");
  const octave = options.octave ?? 0;
  if (![-1,0,1].includes(octave)) throw new Error("Invalid practice settings");
  validateChoirControls(song);
  const src = playSourceOfDoc(song);
  const timingSong = timingDoc?.songs[0];
  if (timingSong) validateChoirControls(timingSong);
  const timing = timingSong ? playSourceOfDoc(timingSong) : src;
  const tl = buildTimeline(src, timing);
  const { speed, first, last, from, to, sec } = timelineWindow(tl, options);
  let initial = playTempo(timing);
  for (const t of tl.tempos) if (t.t <= from) initial = t.bpm;
  const tempos = [{t:0,bpm:initial},...tl.tempos.filter(t=>t.t>from && t.t<to).map(t=>({t:t.t-from,bpm:t.bpm}))];
  const notes = tl.notes.flatMap((n,i) => n.part === part && n.t1 > from && n.t0 < to ? [{
    key:`${revision}:${options.role}:${n.chord.id ?? "rest"}:${i}`, elementId:n.chord.id,
    pitch:n.pitch+octave*12, velocity:n.velocity, startBeat:Math.max(n.t0,from)-from, endBeat:Math.min(n.t1,to)-from,
    startSeconds:sec(Math.max(n.t0,from)), endSeconds:sec(Math.min(n.t1,to)),
  }] : []).sort((a,b)=>a.startSeconds-b.startSeconds);
  const durationSeconds=sec(to), rests: PerformancePlan["rests"]=[];
  let end=0;
  for (const n of notes) { if(n.startSeconds>end) rests.push({startSeconds:end,endSeconds:n.startSeconds}); end=Math.max(end,n.endSeconds); }
  if(end<durationSeconds) rests.push({startSeconds:end,endSeconds:durationSeconds});
  const ids = new Set(song.parts[part].measures.flatMap(m=>m.elements.map(e=>e.id)));
  const assumedAt=(measure:number,beat:number)=>!timing.tempoEvents?.some(t=>t.measure<measure||t.measure===measure&&t.beat<=beat);
  return {version:1,revision,role:options.role,speed,octave,durationBeats:to-from,durationSeconds,tempos,notes,rests,
    anchors:tl.allAnchors.filter(a=>a.t0>=from && a.t0<to && a.chord.id!==undefined && ids.has(a.chord.id)).map(a=>({elementId:a.chord.id,pass:a.pass,occurrence:a.occ??0,seconds:sec(a.t0)})),
    measures:tl.occurrences.slice(first,last+1).map(m=>({measure:m.measure,occurrence:m.occurrence,pass:m.pass,startBeat:m.t0-from,endBeat:m.t1-from,time:{...(src.parts[part].measures[m.measure]?.time ?? timing.parts.find(p=>p.measures[m.measure])!.measures[m.measure]!.time)},startSeconds:sec(m.t0),endSeconds:sec(m.t1),assumedTempo:assumedAt(m.measure,m.sourceFrom)})),
    clicks:tl.clicks.filter(c=>c.t>=from&&c.t<to).map(c=>({seconds:sec(c.t),down:c.down})),
    assumedInitialTempo:assumedAt(tl.occurrences[first].measure,tl.occurrences[first].sourceFrom),
  };
}

/** Derive range/rate/octave from a frozen full-speed plan, including packages compiled by an older v1 reader. */
export function selectPerformance(base: PerformancePlan, options: PerformanceOptions): PerformancePlan {
  const speed=options.speed??1,octave=options.octave??0,first=options.fromOccurrence??0,last=options.toOccurrence??base.measures.length-1;
  if(base.speed!==1||base.octave!==0||base.role!==options.role||!Number.isFinite(speed)||speed<.25||speed>3||![-1,0,1].includes(octave)||!Number.isInteger(first)||!Number.isInteger(last)||first<0||last<first||!base.measures[last])throw new Error("Invalid practice selection");
  const start=base.measures[first],end=base.measures[last],from=start.startSeconds,to=end.endSeconds;
  const seconds=(t:number)=>(t-from)/speed;
  let initial=base.tempos[0].bpm;for(const tempo of base.tempos)if(tempo.t<=start.startBeat)initial=tempo.bpm;
  return {...base,speed,octave,durationBeats:end.endBeat-start.startBeat,durationSeconds:seconds(to),
    tempos:[{t:0,bpm:initial},...base.tempos.filter(t=>t.t>start.startBeat&&t.t<end.endBeat).map(t=>({...t,t:t.t-start.startBeat}))],
    notes:base.notes.filter(n=>n.endSeconds>from&&n.startSeconds<to).map(n=>({...n,pitch:n.pitch+octave*12,startBeat:Math.max(n.startBeat,start.startBeat)-start.startBeat,endBeat:Math.min(n.endBeat,end.endBeat)-start.startBeat,startSeconds:seconds(Math.max(n.startSeconds,from)),endSeconds:seconds(Math.min(n.endSeconds,to))})),
    anchors:base.anchors.filter(a=>a.seconds>=from&&a.seconds<to).map(a=>({...a,seconds:seconds(a.seconds)})),
    measures:base.measures.slice(first,last+1).map(m=>({...m,startBeat:m.startBeat-start.startBeat,endBeat:m.endBeat-start.startBeat,startSeconds:seconds(m.startSeconds),endSeconds:seconds(m.endSeconds)})),
    clicks:base.clicks.filter(c=>c.seconds>=from&&c.seconds<to).map(c=>({...c,seconds:seconds(c.seconds)})),
    rests:base.rests.filter(r=>r.endSeconds>from&&r.startSeconds<to).map(r=>({startSeconds:seconds(Math.max(r.startSeconds,from)),endSeconds:seconds(Math.min(r.endSeconds,to))})),
    assumedInitialTempo:start.assumedTempo??(base.assumedInitialTempo&&!base.tempos.some(t=>t.t>0&&t.t<=start.startBeat)),
  };
}
