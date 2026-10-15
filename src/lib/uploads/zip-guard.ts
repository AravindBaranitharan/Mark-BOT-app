/**
 * Cheap pre-check for zip-based uploads (.xlsx and friends). The zip's central
 * directory records each entry's uncompressed size, so a "zip bomb" (a tiny file
 * that inflates to hundreds of MB) can be rejected before anything decompresses it.
 *
 * Reads only the central directory; nothing is inflated. Returns null when the
 * buffer isn't a plain zip (not a zip at all, truncated, or zip64, which a normal
 * spreadsheet never needs).
 */
export function zipDeclaredSize(buf: Buffer): { entries: number; totalBytes: number } | null {
  const EOCD_SIG = 0x06054b50;
  const CD_SIG = 0x02014b50;
  const EOCD_MIN = 22;
  if (buf.length < EOCD_MIN) return null;

  // The end-of-central-directory record sits at the very end, after an optional comment
  let eocd = -1;
  const lowest = Math.max(0, buf.length - EOCD_MIN - 0xffff);
  for (let i = buf.length - EOCD_MIN; i >= lowest; i--) {
    if (buf.readUInt32LE(i) === EOCD_SIG) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) return null;

  const entries = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  if (entries === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) return null; // zip64
  if (cdOffset + cdSize > buf.length) return null;

  let total = 0;
  let pos = cdOffset;
  for (let n = 0; n < entries; n++) {
    if (pos + 46 > buf.length || buf.readUInt32LE(pos) !== CD_SIG) return null;
    total += buf.readUInt32LE(pos + 24); // uncompressed size
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    pos += 46 + nameLen + extraLen + commentLen;
  }
  return { entries, totalBytes: total };
}
