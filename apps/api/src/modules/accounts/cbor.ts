/** Minimal CBOR reader for WebAuthn attestation objects and COSE keys (definite lengths, no tags, no floats). */
export function decodeCbor(buf: Buffer): unknown {
  const r = readItem(buf, 0);
  return r.value;
}
/** Decodes one item at `offset` and reports how many bytes it used (authData embeds a COSE key before extensions). */
export function decodeCborAt(buf: Buffer, offset: number): { value: unknown; end: number } {
  return readItem(buf, offset);
}

function readItem(buf: Buffer, at: number): { value: unknown; end: number } {
  if (at >= buf.length) throw new Error("cbor: eof");
  const ib = buf[at] as number;
  const major = ib >> 5;
  const info = ib & 31;
  let p = at + 1;
  let len: number;
  if (info < 24) len = info;
  else if (info === 24) len = buf.readUInt8(p++);
  else if (info === 25) {
    len = buf.readUInt16BE(p);
    p += 2;
  } else if (info === 26) {
    len = buf.readUInt32BE(p);
    p += 4;
  } else if (major === 7 && info >= 20) len = 0;
  else throw new Error("cbor: unsupported length");
  switch (major) {
    case 0:
      return { value: len, end: p };
    case 1:
      return { value: -1 - len, end: p };
    case 2:
    case 3: {
      if (p + len > buf.length) throw new Error("cbor: eof");
      const b = buf.subarray(p, p + len);
      return { value: major === 2 ? Buffer.from(b) : b.toString("utf8"), end: p + len };
    }
    case 4: {
      const arr: unknown[] = [];
      for (let i = 0; i < len; i++) {
        const it = readItem(buf, p);
        arr.push(it.value);
        p = it.end;
      }
      return { value: arr, end: p };
    }
    case 5: {
      const m = new Map<unknown, unknown>();
      for (let i = 0; i < len; i++) {
        const k = readItem(buf, p);
        const v = readItem(buf, k.end);
        m.set(k.value, v.value);
        p = v.end;
      }
      return { value: m, end: p };
    }
    case 7:
      return { value: info === 20 ? false : info === 21 ? true : null, end: p };
    default:
      throw new Error("cbor: unsupported type");
  }
}
