"use strict";

function install(target, name, value) {
  if (typeof target[name] === "undefined") {
    Object.defineProperty(target, name, { value, writable: true, configurable: true });
  }
}

if (!process.getBuiltinModule) {
  const builtins = new Set(require("module").builtinModules);
  install(process, "getBuiltinModule", function getBuiltinModule(id) {
    const name = id.replace(/^node:/, "");
    return builtins.has(name) ? require(name) : undefined;
  });
}

if (!globalThis.structuredClone) {
  const { Serializer, deserialize } = require("node:v8");
  const { MessageChannel, receiveMessageOnPort } = require("node:worker_threads");
  install(globalThis, "structuredClone", (value, options) => {
    if (options?.transfer?.length) {
      const { port1, port2 } = new MessageChannel();
      try {
        port1.postMessage(value, options.transfer);
        return receiveMessageOnPort(port2).message;
      } finally {
        port1.close();
        port2.close();
      }
    }
    // 默认 serialize 会把 TypedArray 的底层缓冲区换成整个序列化消息。
    // PDF.js 用原始 ArrayBuffer 的绝对偏移解析 xref，必须保留视图和缓冲区的对应关系。
    const serializer = new Serializer();
    serializer.writeHeader();
    serializer.writeValue(value);
    return deserialize(serializer.releaseBuffer());
  });
}

install(ArrayBuffer.prototype, "transferToFixedLength", function transferToFixedLength(length = this.byteLength) {
  const copy = new ArrayBuffer(length);
  new Uint8Array(copy).set(new Uint8Array(this, 0, Math.min(copy.byteLength, this.byteLength)));
  structuredClone(this, { transfer: [this] });
  return copy;
});

if (!globalThis.ReadableStream || !globalThis.WritableStream || !globalThis.TransformStream) {
  const streams = require("stream/web");
  for (const name of ["ReadableStream", "WritableStream", "TransformStream"]) {
    install(globalThis, name, streams[name]);
  }
}

install(globalThis, "Blob", require("node:buffer").Blob);
if (!globalThis.Response) {
  const { arrayBuffer } = require("node:stream/consumers");
  // PDF.js 在模块加载时安装 Response.bytes，并用它读取本地编码流。
  install(globalThis, "Response", class Response {
    constructor(body) {
      this.body = body;
    }

    arrayBuffer() {
      return arrayBuffer(this.body);
    }
  });
}
install(globalThis, "crypto", require("node:crypto").webcrypto);
install(globalThis, "DOMException", class DOMException extends Error {
  constructor(message = "", name = "Error") {
    super(message);
    this.name = name;
  }
});

install(Array.prototype, "findLastIndex", function findLastIndex(predicate, thisArg) {
  if (typeof predicate !== "function") throw new TypeError("Expected a predicate");
  for (let index = this.length - 1; index >= 0; index--) {
    if (predicate.call(thisArg, this[index], index, this)) return index;
  }
  return -1;
});
install(Array.prototype, "findLast", function findLast(predicate, thisArg) {
  if (typeof predicate !== "function") throw new TypeError("Expected a predicate");
  for (let index = this.length - 1; index >= 0; index--) {
    const value = this[index];
    if (predicate.call(thisArg, value, index, this)) return value;
  }
  return undefined;
});
install(Array.prototype, "toSorted", function toSorted(compare) {
  return Array.from(this).sort(compare);
});
install(Array.prototype, "toReversed", function toReversed() {
  return Array.from(this).reverse();
});
install(Array.prototype, "with", function withValue(index, value) {
  const length = this.length;
  const offset = Math.trunc(+index) || 0;
  const at = offset < 0 ? length + offset : offset;
  if (at < 0 || at >= length) throw new RangeError("Array index out of range");
  return Array.from({ length }, (_, i) => i === at ? value : this[i]);
});

install(Promise, "withResolvers", function withResolvers() {
  let resolve, reject;
  const promise = new this((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
});
install(Object, "hasOwn", function hasOwn(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
});
install(URL, "parse", function parse(input, base) {
  try {
    return new URL(input, base);
  } catch {
    return null;
  }
});
install(URL, "canParse", function canParse(input, base) {
  return URL.parse(input, base) !== null;
});

install(Map.prototype, "getOrInsert", function getOrInsert(key, value) {
  if (this.has(key)) return this.get(key);
  this.set(key, value);
  return value;
});
install(Map.prototype, "getOrInsertComputed", function getOrInsertComputed(key, compute) {
  if (typeof compute !== "function") throw new TypeError("Expected a callback");
  if (this.has(key)) return this.get(key);
  const value = compute(key === 0 ? 0 : key);
  this.set(key, value);
  return value;
});
