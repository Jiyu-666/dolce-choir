/**
 * 导入曲持久化（wx 依赖层，薄封装）。
 * - 索引：storage key 'songs:index' = [id,...]
 * - 单曲：storage key 'song:<id>' = 完整模型 JSON
 * - 超过 STORAGE_LIMIT 的模型改走文件系统（USER_DATA_PATH/songs/<id>.json），
 *   索引项标记 fileBacked，读取时自动分流。
 * 失败（容量满/读写异常）原样抛出，由页面提示，不静默丢失。
 */

const INDEX_KEY = 'songs:index';
const SONG_PREFIX = 'song:';
const STORAGE_LIMIT = 900 * 1024; // 单曲 storage 上限（留余量，总限额 10MB 共享）

function utf8ByteLength(str) {
  if (typeof Buffer !== 'undefined' && typeof Buffer.byteLength === 'function') {
    return Buffer.byteLength(str, 'utf8');
  }
  let bytes = 0;
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      const next = str.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        i += 1;
      } else {
        bytes += 3;
      }
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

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

function putSong(model) {
  if (!model || !model.id) throw new Error('歌曲模型缺少 id');
  const json = JSON.stringify(model);
  const ids = readIndex().filter((x) => x !== model.id);
  ids.push(model.id);
  if (utf8ByteLength(json) <= STORAGE_LIMIT) {
    wx.setStorageSync(SONG_PREFIX + model.id, { fileBacked: false, model });
  } else {
    // 大谱走文件系统
    const fs = wx.getFileSystemManager();
    const dir = wx.env.USER_DATA_PATH + '/songs';
    try { fs.mkdirSync(dir, true); } catch (err) { /* 已存在 */ }
    const path = dir + '/' + model.id + '.json';
    fs.writeFileSync(path, json, 'utf8');
    wx.setStorageSync(SONG_PREFIX + model.id, { fileBacked: true, path });
  }
  writeIndex(ids);
  return model.id;
}

function removeSong(id) {
  try {
    const raw = wx.getStorageSync(SONG_PREFIX + id);
    if (raw && raw.fileBacked) {
      try { wx.getFileSystemManager().unlinkSync(raw.path); } catch (err) { /* 文件已不在 */ }
    }
    wx.removeStorageSync(SONG_PREFIX + id);
  } catch (err) { /* 忽略单项清理失败 */ }
  writeIndex(readIndex().filter((x) => x !== id));
}

module.exports = { listSongs, getSong, putSong, removeSong, STORAGE_LIMIT };
