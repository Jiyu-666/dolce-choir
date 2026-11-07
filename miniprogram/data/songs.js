/**
 * 内置示例曲。内容与本仓库 public/choir/demo.musicxml 完全一致：
 * 《四声部练习曲 · SATB warm-up》，Dolce Choir 自制，CC0。
 * 4/4 拍，divisions=1（数字即四分音符拍）；第 1–2 小节 90 BPM，第 3–4 小节 72 BPM。
 * 全曲名义时长 = 8×60/90 + 8×60/72 = 5.333…+6.666… = 12 秒（验收用例据此核对）。
 */

const DEMO_SONG = {
  id: 'demo-satb-warmup',
  title: '四声部练习曲',
  subtitle: 'SATB warm-up · CC0 自制示例',
  license: 'CC0（本项目自制练习曲）',
  beatsPerMeasure: 4,
  measureCount: 4,
  // 速度事件：t 为四分音符拍位置，bpm 为四分音符每分钟
  tempos: [
    { t: 0, bpm: 90 },
    { t: 8, bpm: 72 },
  ],
  parts: {
    S: [
      'C5', 'D5', 'E5', 'G5',
      'F5', 'E5', 'D5', 'C5',
      'D5', 'E5', 'F5', 'D5',
      { note: 'C5', beats: 4 },
    ],
    A: [
      'G4', 'A4', 'C5', 'C5',
      'A4', 'G4', 'G4', 'E4',
      'F4', 'G4', 'A4', 'F4',
      { note: 'E4', beats: 4 },
    ],
    T: [
      'E4', 'F4', 'G4', 'E4',
      'C4', 'C4', 'B3', 'C4',
      'A3', 'C4', 'D4', 'B3',
      { note: 'G3', beats: 4 },
    ],
    B: [
      'C3', 'F3', 'C3', 'C3',
      'F3', 'C3', 'G2', 'C3',
      'D3', 'C3', 'D3', 'G2',
      { note: 'C3', beats: 4 },
    ],
  },
};

const SONGS = [DEMO_SONG];

module.exports = { SONGS, DEMO_SONG };
