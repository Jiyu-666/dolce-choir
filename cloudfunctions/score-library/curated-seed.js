'use strict';

const { createHash } = require('node:crypto');
const demoScores = require('./lib/demo-scores.json');

// Beethoven, Symphony No. 9, Op. 125 (1824), finale theme.
// Eight-measure excerpt in C with a simple SATB/Piano arrangement dedicated to CC0.
const melody = ['E E F G', 'G F E D', 'C C D E', 'E D D', 'E E F G', 'G F E D', 'C C D E', 'D C C'];
const alto = ['C C C E', 'E D C B', 'G G A C', 'C B B', 'C C C E', 'E D C B', 'G G A C', 'B G G'];
const tenor = ['G G A C', 'C A G G', 'E E F G', 'G G G', 'G G A C', 'C A G G', 'E E F G', 'G E E'];
const bass = ['C C F C', 'C D C G', 'C C F C', 'C G G', 'C C F C', 'C D C G', 'C C F C', 'G C C'];
const parts = [
  { id: 'S', name: 'Soprano', bars: melody, octave: 4, clef: 'G' },
  { id: 'A', name: 'Alto', bars: alto, octave: 4, clef: 'G' },
  { id: 'T', name: 'Tenor', bars: tenor, octave: 3, clef: 'G' },
  { id: 'B', name: 'Bass', bars: bass, octave: 2, clef: 'F' },
  { id: 'Pno', name: 'Piano', bars: bass, octave: 3, clef: 'F' },
];
const xmlInline = '<?xml version="1.0" encoding="UTF-8"?>' +
  '<score-partwise version="4.0"><work><work-title>Ode to Joy</work-title></work>' +
  '<identification><creator type="composer">Ludwig van Beethoven</creator><rights>Public-domain theme; CC0 arrangement</rights></identification>' +
  '<part-list>' + parts.map(({ id, name }) => '<score-part id="' + id + '"><part-name>' + name +
    '</part-name></score-part>').join('') + '</part-list>' +
  parts.map(({ id, bars, octave, clef }) => '<part id="' + id + '">' + bars.map((bar, index) => {
    const steps = bar.split(' ');
    const attributes = index ? '' : '<attributes><divisions>2</divisions><key><fifths>0</fifths></key>' +
      '<time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>' + clef +
      '</sign><line>' + (clef === 'F' ? 4 : 2) + '</line></clef></attributes>';
    const tempo = !index && id === 'S' ? '<sound tempo="96"/>' : '';
    return '<measure number="' + (index + 1) + '">' + attributes + tempo + steps.map((step, i) => {
      const duration = steps.length === 4 ? 2 : [3, 1, 4][i];
      const type = duration === 1 ? 'eighth' : duration === 4 ? 'half' : 'quarter';
      return '<note><pitch><step>' + step + '</step><octave>' + octave + '</octave></pitch><duration>' +
        duration + '</duration><voice>1</voice><type>' + type + '</type>' + (duration === 3 ? '<dot/>' : '') + '</note>';
    }).join('') + '</measure>';
  }).join('') + '</part>').join('') + '</score-partwise>';

const BUILTIN_CURATED_SEED = [
  { slug: 'ave-verum-corpus', title: '圣体颂', titleEn: 'Ave Verum Corpus K.618', composer: 'W. A. Mozart',
    voicing: 'SATB + Piano', license: 'Public domain', demoSongId: 'demo-ave-verum' },
  { slug: 'jasmine-flower', title: '茉莉花', titleEn: 'Jasmine Flower', composer: 'Jiangsu folk song',
    voicing: 'SATB + Piano', license: 'CC0 arrangement of a traditional melody', demoSongId: 'demo-jasmine-flower' },
  { slug: 'ode-to-joy', title: '欢乐颂', titleEn: 'Ode to Joy', composer: 'Ludwig van Beethoven',
    voicing: 'SATB + Piano', license: 'Public-domain theme; CC0 arrangement', xmlInline },
].map((item) => {
  const xml = item.xmlInline ?? demoScores[item.demoSongId];
  const revision = createHash('sha256').update(xml, 'utf8').digest('hex');
  const bindings = ['S', 'A', 'T', 'B'].map((role) => ({ role, name: role, partId: role, staff: 1, voice: 1, confirmed: true }));
  return { ...item, id: item.slug, status: 'published', revision, mapping: { version: 1, revision, bindings },
    pianoPartIds: ['Pno'], reviewStatus: 'confirmed', lowConfidenceCount: 0 };
});

module.exports = BUILTIN_CURATED_SEED;
