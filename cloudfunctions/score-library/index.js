'use strict';

const { createHash, randomBytes } = require('node:crypto');
const { deflateSync } = require('node:zlib');
const { serialize, deserialize } = require('node:v8');
// CloudBase Node 16.13 lacks structuredClone. Projection clones plain ScoreDoc data.
if (!globalThis.structuredClone) globalThis.structuredClone = (value) => deserialize(serialize(value));
const { assertNoAudioPayload, fields, localIdOf, revisionOf, validateBackup, readLibraryXml,
  validateCuratedReview, mappingToWire, audioForbidden } = require('./lib/library-payload.js');
const scoreParser = require('./lib/score.cjs');
const { projectChoir } = require('./lib/performance.cjs');
const BUILTIN_CURATED_SEED = require('./curated-seed.js');
const demoScores = require('./lib/demo-scores.json');
const ENV_ID = 'dolce-d0g4g643258589ae3';
const INLINE_LIMIT = 450 * 1024;
const FILE_LIMIT = 2 * 1024 * 1024;
const MAX_COMPRESSED_BYTES = 650 * 1024;
const METADATA_LIMIT = 64 * 1024;
const RESERVATIONS = 'user_score_uploads';
const RESERVATION_TTL = 15 * 60 * 1000;
const storagePath = /^cloud:\/\/([a-zA-Z0-9._-]+)\/(.+)$/;
const sha256 = (value) => createHash('sha256').update(value).digest('hex');

function fail(code, message) {
  throw Object.assign(new Error(message), { code });
}

function collectionMissing(error) {
  return Number(error?.errCode ?? error?.code) === -502005 ||
    /collection.{0,100}(?:not exist|not found|does not exist)|DATABASE_COLLECTION_NOT_EXIST/i.test(error?.errMsg || error?.message || '');
}

function pick(record, keys) {
  return Object.fromEntries(keys.filter((key) => record[key] !== undefined).map((key) => [key, record[key]]));
}

function curatedMetadata(record) {
  return {
    ...pick(record, ['slug', 'title', 'titleEn', 'composer', 'voicing', 'license', 'demoSongId', 'updatedAt']),
    id: record.id || record._id || record.slug,
  };
}

function ownerOf(cloud) {
  const openid = cloud.getWXContext()?.OPENID;
  if (typeof openid !== 'string' || !/^[A-Za-z0-9_-]+$/.test(openid)) fail('LIBRARY_AUTH_REQUIRED', 'Sign in to use score backups.');
  return openid;
}

function filePath(fileID) {
  const match = typeof fileID === 'string' && storagePath.exec(fileID);
  if (match && (match[1] === ENV_ID || match[1].startsWith(ENV_ID + '.'))) return match[2];
  return '';
}

function validateXml(xml, limit, revision, revisionError = 'LIBRARY_INVALID_XML') {
  if (typeof xml !== 'string') fail('LIBRARY_INVALID_XML', 'MusicXML is required.');
  if (Buffer.byteLength(xml, 'utf8') > limit) fail('LIBRARY_SCORE_TOO_LARGE', 'The score exceeds the MusicXML size limit.');
  const doc = readLibraryXml(xml, scoreParser);
  if (!revisionOf(revision) || sha256(xml) !== revision) fail(revisionError, 'MusicXML does not match the score revision.');
  return doc;
}

const SCORE_FIELDS = ['title', 'source', 'revision', 'mapping', 'pianoPartIds', 'reviewStatus', 'lowConfidenceCount', 'hasAmbiguity', 'reviewItems'];
const USER_FIELDS = ['localId', 'updatedAt', ...SCORE_FIELDS];
const USER_LIST_FIELDS = ['localId', 'title', 'revision', 'reviewStatus', 'lowConfidenceCount', 'updatedAt'];

async function downloadScoreFile(cloud, fileID) {
  const { fileContent } = await cloud.downloadFile({ fileID });
  if (!Buffer.isBuffer(fileContent)) fail('LIBRARY_INVALID_XML', 'The MusicXML file could not be read.');
  if (fileContent.length > FILE_LIMIT) fail('LIBRARY_SCORE_TOO_LARGE', 'The score exceeds the MusicXML size limit.');
  const xml = fileContent.toString('utf8');
  if (!Buffer.from(xml, 'utf8').equals(fileContent)) audioForbidden();
  return { xml, fileContent };
}

function compressScoreForTransport(xml) {
  if (Buffer.byteLength(xml, 'utf8') <= INLINE_LIMIT) return null;
  const compressed = deflateSync(xml);
  if (compressed.length > MAX_COMPRESSED_BYTES) {
    fail('LIBRARY_SCORE_TOO_LARGE', 'The compressed score exceeds the 650 KiB transport limit.');
  }
  return compressed;
}

function xmlResponse(xml) {
  const compressed = compressScoreForTransport(xml);
  return compressed ? { xmlZlibBase64: compressed.toString('base64') } : { xmlInline: xml };
}

function createHandler({ cloud, db = cloud.database() }) {
  async function deleteFile(fileID) {
    try {
      const result = await cloud.deleteFile({ fileList: [fileID] });
      const status = result?.fileList?.find((file) => file.fileID === fileID)?.status;
      if (status === 0 || status === -503003) return;
    } catch (error) {
      if (Number(error.errCode ?? error.code) === -503003) return;
      fail('LIBRARY_UNAVAILABLE', 'Cloud Storage could not remove the score file.');
    }
    fail('LIBRARY_UNAVAILABLE', 'Cloud Storage could not remove the score file.');
  }

  function ownedPath(fileID, openid) {
    const path = filePath(fileID);
    return ['user-scores/', 'user-scores-verified/'].some((prefix) => path.startsWith(prefix + openid + '/')) &&
      /^[\w-]+\/[\w-]+\/[\w-]+(?:\/[\w-]+)?\.(?:xml|musicxml)$/.test(path);
  }

  async function pruneFile(openid, xmlFileID) {
    if (!ownedPath(xmlFileID, openid)) return;
    const { data } = await db.collection('user_scores').where({ _openid: openid, xmlFileID }).limit(1).get();
    if (!data?.length) await deleteFile(xmlFileID);
  }

  async function reserveUpload(openid, event) {
    fields(event, { localId: localIdOf, revision: revisionOf });
    const { localId, revision } = event;
    const token = randomBytes(16).toString('hex');
    const expiresAt = new Date(Date.now() + RESERVATION_TTL);
    const data = { _openid: openid, localId, revision, expiresAt };
    try { await db.collection(RESERVATIONS).doc(token).set({ data }); } catch (error) {
      if (!collectionMissing(error)) throw error;
      try { await db.createCollection(RESERVATIONS); } catch (_) { /* A concurrent request may have created it. */ }
      await db.collection(RESERVATIONS).doc(token).set({ data });
    }
    return { ok: true, uploadPath: 'user-scores/' + openid + '/' + localId + '/' + revision + '-' + token + '.xml' };
  }

  async function findReservation(fileID, openid, localId, revision) {
    const path = filePath(fileID);
    if (!localIdOf(localId) || !revisionOf(revision)) fail('LIBRARY_STORAGE_FORBIDDEN', 'Invalid reservation scope.');
    const prefix = 'user-scores/' + openid + '/' + localId + '/' + revision + '-';
    const token = path.startsWith(prefix) && /^([a-f0-9]{32})\.xml$/.exec(path.slice(prefix.length))?.[1];
    if (token) {
      const query = db.collection(RESERVATIONS).where({ _id: token, _openid: openid, localId, revision });
      try {
        const { data } = await query.limit(1).get();
        if (data?.length) {
          if (new Date(data[0].expiresAt).getTime() > Date.now()) return query;
          await deleteFile(fileID);
          await query.remove();
        }
      } catch (error) {
        if (!collectionMissing(error)) throw error;
      }
    }
    fail('LIBRARY_STORAGE_FORBIDDEN', 'A current upload reservation is required for this score revision.');
  }

  async function curatedBy(field, value) {
    const result = await db.collection('curated_scores').where({ status: 'published', [field]: value }).limit(1).get();
    return result.data?.[0];
  }

  async function upsert(data, openid) {
    const collection = db.collection('user_scores');
    const existing = await collection.where({ _openid: openid, localId: data.localId }).limit(1).get();
    // A deterministic ID makes concurrent first writes use the same document.
    const id = existing.data?.[0]?._id ||
      createHash('sha256').update(openid + '\0' + data.localId).digest('hex').slice(0, 32);
    await collection.doc(id).set({ data });
    return existing.data?.[0]?.xmlFileID;
  }

  async function saveUserScore(data, openid) {
    try { return await upsert(data, openid); } catch (error) {
      if (!collectionMissing(error)) throw error;
      if (typeof db.createCollection === 'function') {
        try { await db.createCollection('user_scores'); } catch (_) { /* A concurrent request may have created it. */ }
        try {
          return await upsert(data, openid);
        } catch (retryError) {
          if (!collectionMissing(retryError)) throw retryError;
        }
      }
      fail('LIBRARY_COLLECTION_MISSING', 'Create the user_scores collection in the CloudBase console and retry.');
    }
  }

  return async function handler(event = {}) {
    try {
      const { action, ...request } = event;
      if (action !== 'syncUpsertUserScore') assertNoAudioPayload(event);
      switch (action) {
        case 'ping':
          return { ok: true, service: 'score-library', node: process.version };
        case 'listCurated': {
          try {
            const { data } = await db.collection('curated_scores').where({ status: 'published' })
              .orderBy('updatedAt', 'desc').limit(50).get();
            if (data?.length) return { ok: true, items: data.map(curatedMetadata), source: 'db' };
          } catch (error) {
            if (!collectionMissing(error)) throw error;
          }
          return { ok: true, items: BUILTIN_CURATED_SEED.map(curatedMetadata), source: 'seed' };
        }
        case 'getCurated': {
          const { slug, id } = event;
          const key = slug || id;
          if (typeof key !== 'string' || !/^[\w-]{1,128}$/.test(key)) fail('LIBRARY_INVALID_SCORE', 'Invalid curated score ID.');
          let record;
          try {
            record = slug ? await curatedBy('slug', slug) : await curatedBy('_id', id) || await curatedBy('slug', id) || await curatedBy('id', id);
          } catch (error) {
            if (!collectionMissing(error)) throw error;
          }
          record ||= BUILTIN_CURATED_SEED.find((item) => item.slug === key || item.id === key);
          if (!record) fail('LIBRARY_NOT_FOUND', 'Published score not found.');
          const builtin = BUILTIN_CURATED_SEED.includes(record);
          const xml = record.xmlInline ?? (builtin && record.demoSongId ? demoScores[record.demoSongId] : undefined) ??
            (record.xmlFileID ? (await downloadScoreFile(cloud, record.xmlFileID)).xml : undefined);
          const doc = validateXml(xml, FILE_LIMIT, record.revision);
          const metadata = { ...curatedMetadata(record), ...pick(record, SCORE_FIELDS) };
          if (builtin) metadata.mapping = mappingToWire(record.mapping);
          else delete metadata.demoSongId;
          assertNoAudioPayload(metadata);
          validateCuratedReview(metadata, doc, projectChoir);
          return { ok: true, ...metadata, ...(record.xmlFileID ? { xmlFileID: record.xmlFileID } : {}),
            ...(metadata.demoSongId ? {} : xmlResponse(xml)) };
        }
        case 'listUserScores':
        case 'getUserScore': {
          const openid = ownerOf(cloud);
          const list = action === 'listUserScores';
          if (!list && !localIdOf(event.localId)) fail('LIBRARY_INVALID_SCORE', 'Invalid local score ID.');
          const filter = list ? { _openid: openid } : { _openid: openid, localId: event.localId };
          try {
            const query = db.collection('user_scores').where(filter);
            const { data } = list ? await query.orderBy('updatedAt', 'desc').limit(50).get() : await query.limit(1).get();
            if (list) return { ok: true, items: (data || []).map((record) => pick(record, USER_LIST_FIELDS)) };
            const record = data?.[0];
            if (record?._openid === openid) {
              if (!record.xmlInline && !ownedPath(record.xmlFileID, openid)) {
                fail('LIBRARY_STORAGE_FORBIDDEN', 'This backup does not own the score file.');
              }
              const xml = record.xmlInline ?? (await downloadScoreFile(cloud, record.xmlFileID)).xml;
              validateXml(xml, FILE_LIMIT, record.revision);
              const metadata = pick(record, USER_FIELDS);
              const { updatedAt, ...backup } = metadata;
              validateBackup({ ...backup, xmlInline: xml });
              return { ok: true, ...metadata, ...xmlResponse(xml) };
            }
          } catch (error) {
            if (!collectionMissing(error)) throw error;
            if (list) return { ok: true, items: [], collectionMissing: true };
          }
          fail('LIBRARY_NOT_FOUND', 'Cloud backup not found.');
          break;
        }
        case 'reserveUpload':
          return await reserveUpload(ownerOf(cloud), request);
        case 'syncUpsertUserScore': {
          const openid = ownerOf(cloud);
          const { localId, revision, xmlInline, xmlFileID } = request;
          const reservation = xmlFileID === undefined ? null : await findReservation(xmlFileID, openid, localId, revision);
          const metadata = pick(request, SCORE_FIELDS);
          let bytes;
          try {
            validateBackup(request);
            if (Buffer.byteLength(JSON.stringify(metadata), 'utf8') > METADATA_LIMIT) {
              fail('LIBRARY_SCORE_TOO_LARGE', 'The score review metadata is too large.');
            }
            if (reservation) {
              const { xml, fileContent } = await downloadScoreFile(cloud, xmlFileID);
              validateXml(xml, FILE_LIMIT, revision);
              compressScoreForTransport(xml);
              bytes = fileContent;
            } else validateXml(xmlInline, INLINE_LIMIT, revision, 'LIBRARY_INVALID_SCORE');
          } finally {
            if (reservation) {
              await deleteFile(xmlFileID);
              if ((await reservation.remove()).stats?.removed !== 1) {
                fail('LIBRARY_STORAGE_FORBIDDEN', 'A current upload reservation is required for this score revision.');
              }
            }
          }
          const data = { ...metadata, localId, title: metadata.title.trim(), _openid: openid, updatedAt: new Date().toISOString() };
          if (bytes) {
            const cloudPath = `user-scores-verified/${openid}/${localId}/${revision}.xml`;
            const uploaded = await cloud.uploadFile({ cloudPath, fileContent: bytes });
            data.xmlFileID = uploaded.fileID;
          } else data.xmlInline = xmlInline;
          let previousFile;
          try { previousFile = await saveUserScore(data, openid); } catch (error) {
            if (data.xmlFileID) await pruneFile(openid, data.xmlFileID).catch(() => {});
            throw error;
          }
          if (previousFile && previousFile !== data.xmlFileID) await pruneFile(openid, previousFile);
          return { ok: true, localId: data.localId, updatedAt: data.updatedAt };
        }
        case 'deleteUserScore': {
          const openid = ownerOf(cloud);
          if (!localIdOf(event.localId)) fail('LIBRARY_INVALID_SCORE', 'Invalid local score ID.');
          const query = db.collection('user_scores').where({ _openid: openid, localId: event.localId });
          try {
            const { data } = await query.limit(1).get();
            const { stats } = await query.remove();
            if (stats?.removed) await pruneFile(openid, data?.[0]?.xmlFileID);
            return { ok: true, deleted: stats?.removed || 0 };
          } catch (error) {
            if (!collectionMissing(error)) throw error;
            return { ok: true, deleted: 0 };
          }
        }
        default:
          fail('LIBRARY_INVALID_ACTION', 'Unknown score library action.');
      }
    } catch (error) {
      if (typeof error?.code === 'string' && error.code.startsWith('LIBRARY_')) {
        return { ok: false, code: error.code, message: error.message };
      }
      return { ok: false, code: 'LIBRARY_UNAVAILABLE', message: 'The score library is temporarily unavailable.' };
    }
  };
}

let deployedHandler;
async function main(event) {
  if (!deployedHandler) {
    const cloud = require('wx-server-sdk');
    cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
    deployedHandler = createHandler({ cloud });
  }
  return deployedHandler(event);
}

module.exports = { main, createHandler, BUILTIN_CURATED_SEED, assertNoAudioPayload };
