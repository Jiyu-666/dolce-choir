const demoXml = require('./demo-xml.js');
const catalog = require('./demo-catalog.js');
const { songFromMusicXml, confirmMapping } = require('../utils/songmodel.js');

const DEMO_SONG = {
    id: 'demo-satb-warmup',
    title: '四声部练习曲',
    subtitle: 'SATB warm-up · CC0 自制示例',
};

const SONGS = [
    DEMO_SONG,
    { id: 'demo-ave-verum', title: '圣体颂', titleEn: 'Ave Verum Corpus',
        subtitle: '莫扎特 · K.618 开篇', subtitleEn: 'Mozart · K.618 opening', hasPiano: true },
    { id: 'demo-jasmine-flower', title: '茉莉花', titleEn: 'Jasmine Flower',
        subtitle: '江苏民歌 · CC0 混声编配', subtitleEn: 'Jiangsu folk song · CC0 arrangement', hasPiano: true },
];
const models = new Map();

function getDemoSong() {
    return getDemoSongById(DEMO_SONG.id);
}

function getDemoSongById(songId) {
    const id = !songId || songId === 'demo' ? DEMO_SONG.id : songId;
    const song = SONGS.find((item) => item.id === id);
    if (!song) return null;
    if (!models.has(id)) {
        const model = songFromMusicXml(id === DEMO_SONG.id ? demoXml : catalog[id]);
        const bindings = ['S', 'A', 'T', 'B'].map((role) => ({
            role, partId: role, staff: 1, voice: 1, name: role, confirmed: true,
        }));
        if (song.hasPiano) model.meta.pianoPartIds = ['Pno'];
        models.set(id, confirmMapping({ ...model, id, title: song.title }, bindings));
    }
    return models.get(id);
}

module.exports = { SONGS, getDemoSong, getDemoSongById };
