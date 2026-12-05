/**
 * 导入曲持久化（wx 依赖层，薄封装）。
 * - 索引：storage key 'songs:index' = [id,...]
 * - 单曲：storage key 'song:<id>' = 完整模型 JSON
 * - 超过 STORAGE_LIMIT 的模型改走文件系统（USER_DATA_PATH/songs/<id>.json），
 *   索引项标记 fileBacked，读取时自动分流。
 * 失败（容量满/读写异常）原样抛出，由页面提示，不静默丢失。
 */

const { stageOmr, removeOmr, utf8ByteLength } = require('./omrstore.js');
const INDEX_KEY = 'songs:index';
const SONG_PREFIX = 'song:';
const STORAGE_LIMIT = 900 * 1024; // 单曲 storage 上限（留余量，总限额 10MB 共享）

function readIndex() {
  try {
    return wx.getStorageSync(INDEX_KEY) || [];
  } catch (err) {
    return [];
  }
}

function writeIndex(ids) {
  wx.setStorageSync(INDEX_KEY, ids);
}

function listSongs() {
  const out = [];
  for (const id of readIndex()) {
    const model = getSong(id);
    if (model) out.push(model);
  }
  return out;
}

function getSong(id) {
  try {
    const raw = wx.getStorageSync(SONG_PREFIX + id);
    if (!raw) return null;
    if (raw.fileBacked) {
      const fs = wx.getFileSystemManager();
      const text = fs.readFileSync(raw.path, 'utf8');
      return JSON.parse(text);
    }
    return raw.model || null;
  } catch (err) {
    return null;
  }
}

function putSong(model, sidecar) {
  if (!model || !model.id) throw new Error('歌曲模型缺少 id');
  if (sidecar && (sidecar.songId !== model.id || sidecar.revision !== model.revision)) {
    throw new Error('OMR sidecar does not match the score');
  }
  const json = JSON.stringify(model);
  const key = SONG_PREFIX + model.id;
  const prev = wx.getStorageSync(key);
  const ids = readIndex();
  const staged = sidecar && stageOmr(sidecar);
  let path;
  let written = false;
  let indexed = false;
  try {
    let record = { fileBacked: false, model };
    if (utf8ByteLength(json) > STORAGE_LIMIT) {
      const fs = wx.getFileSystemManager();
      const dir = wx.env.USER_DATA_PATH + '/songs';
      try { fs.mkdirSync(dir, true); } catch (_) { /* 已存在 */ }
      const base = dir + '/' + encodeURIComponent(model.id);
      path = base + (prev?.path === base + '.json' ? '.next.json' : '.json');
      fs.writeFileSync(path, json, 'utf8');
      record = { fileBacked: true, path };
    }
    wx.setStorageSync(key, record);
    written = true;
    if (ids[ids.length - 1] !== model.id) {
      writeIndex([...ids.filter((id) => id !== model.id), model.id]);
      indexed = true;
    }
    if (staged) staged.commit();
  } catch (error) {
    staged?.discard();
    try {
      if (written) {
        if (prev) wx.setStorageSync(key, prev);
        else wx.removeStorageSync(key);
      }
      if (indexed) writeIndex(ids);
    } catch (rollbackError) {
      // The song may still point at the new payload. Preserve both files for recovery.
      throw Object.assign(new Error('Could not roll back song storage'), { code: 'SONG_ROLLBACK_FAILED', cause: rollbackError });
    }
    unlinkSongFile(path);
    throw error;
  }
  if (prev?.fileBacked && prev.path !== path) unlinkSongFile(prev.path);
  return model.id;
}

function unlinkSongFile(path) {
  if (!path) return;
  try { wx.getFileSystemManager().unlinkSync(path); } catch (_) { /* 文件已不在 */ }
}

function removeSong(id) {
  try {
    const raw = wx.getStorageSync(SONG_PREFIX + id);
    if (raw && raw.fileBacked) {
      try { wx.getFileSystemManager().unlinkSync(raw.path); } catch (err) { /* 文件已不在 */ }
    }
    wx.removeStorageSync(SONG_PREFIX + id);
  } catch (err) { /* 忽略单项清理失败 */ }
  removeOmr(id);
  writeIndex(readIndex().filter((x) => x !== id));
}

module.exports = { listSongs, getSong, putSong, removeSong, STORAGE_LIMIT };
