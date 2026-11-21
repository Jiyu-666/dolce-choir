const demoXml = require('./demo-xml.js');
const { songFromMusicXml, confirmMapping } = require('../utils/songmodel.js');

const DEMO_SONG = {
    id: 'demo-satb-warmup',
    title: '四声部练习曲',
    subtitle: 'SATB warm-up · CC0 自制示例',
};

let demoModel;

function getDemoSong() {
    if (!demoModel) {
        const model = songFromMusicXml(demoXml);
        // 此自制谱的四个 MusicXML part ID 就是已知的 SATB 声部。
        const bindings = ['S', 'A', 'T', 'B'].map((role) => ({
            role, partId: role, staff: 1, voice: 1, name: role, confirmed: true,
        }));
        demoModel = confirmMapping({ ...model, id: DEMO_SONG.id, title: DEMO_SONG.title }, bindings);
    }
    return demoModel;
}

module.exports = { SONGS: [DEMO_SONG], getDemoSong };
