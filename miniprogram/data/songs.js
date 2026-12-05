const catalog = require('./demo-catalog.js');
const { songFromMusicXml, confirmMapping } = require('../utils/songmodel.js');

const DEMO_SONG = { id: 'demo-jasmine-flower', title: '茉莉花', titleEn: 'Jasmine Flower',
    subtitle: '江苏民歌 · CC0 混声编配', subtitleEn: 'Jiangsu folk song · CC0 arrangement', hasPiano: true };
const SONGS = [DEMO_SONG];
const LEGACY_DEMO_ID = 'demo-satb-warmup';
const models = new Map();

function getDemoSong() {
    return getDemoSongById(DEMO_SONG.id);
}

function getDemoSongById(songId) {
    const id = !songId || songId === 'demo' ? DEMO_SONG.id : songId;
    const legacy = id === LEGACY_DEMO_ID;
    if (!legacy && id !== DEMO_SONG.id) return null;
    if (!models.has(id)) {
        const xml = legacy ? require('./demo-xml.js') : catalog[id];
        const model = songFromMusicXml(xml);
        const bindings = ['S', 'A', 'T', 'B'].map((role) => ({
            role, partId: role, staff: 1, voice: 1, name: role, confirmed: true,
        }));
        if (!legacy) model.meta.pianoPartIds = ['Pno'];
        models.set(id, confirmMapping({ ...model, id, title: legacy ? '四声部练习曲' : DEMO_SONG.title }, bindings));
    }
    return models.get(id);
}

module.exports = { SONGS, getDemoSong, getDemoSongById };
