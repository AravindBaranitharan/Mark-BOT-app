/**
 * Server-side validation for user-uploaded asset files (ARCH-10).
 *
 * Two independent checks are required because either one alone is spoofable:
 *  - `mimeType` comes straight from the browser's `File.type` / form field and
 *    is fully attacker-controlled.
 *  - A file extension is just a name and proves nothing about content.
 *
 * So we allowlist the declared MIME type AND sniff the actual file bytes
 * (magic numbers) to confirm they match the declared type's family before
 * anything reaches S3. This blocks disguised HTML/SVG (which could execute
 * under the bucket's origin if served inline) and other spoofed uploads.
 */

type FileFamily = "image" | "video" | "audio" | "pdf" | "office";

const ALLOWED_MIME_TYPES: Record<string, FileFamily> = {
  "image/jpeg": "image",
  "image/png": "image",
  "image/gif": "image",
  "image/webp": "image",
  "video/mp4": "video",
  "video/quicktime": "video",
  "video/webm": "video",
  "video/x-msvideo": "video",
  "audio/mpeg": "audio",
  "audio/mp3": "audio",
  "audio/wav": "audio",
  "audio/x-wav": "audio",
  "audio/ogg": "audio",
  "application/pdf": "pdf",
  "application/msword": "office",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
    "office",
};

// Deliberately excludes image/svg+xml, text/html, and anything script-executable.

const MAX_BYTES_BY_FAMILY: Record<FileFamily, number> = {
  image: 25 * 1024 * 1024, // 25 MB
  video: 1024 * 1024 * 1024, // 1 GB
  audio: 100 * 1024 * 1024, // 100 MB
  pdf: 50 * 1024 * 1024, // 50 MB
  office: 50 * 1024 * 1024, // 50 MB
};

function bytesStartWith(buf: Buffer, offset: number, sig: number[]): boolean {
  if (buf.length < offset + sig.length) return false;
  for (let i = 0; i < sig.length; i++) {
    if (buf[offset + i] !== sig[i]) return false;
  }
  return true;
}

function asciiAt(buf: Buffer, offset: number, len: number): string {
  if (buf.length < offset + len) return "";
  return buf.toString("ascii", offset, offset + len);
}

/** Sniff the actual family of a file from its magic-number bytes. Returns null if unrecognized. */
function sniffFamily(buf: Buffer): FileFamily | null {
  if (bytesStartWith(buf, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    return "image"; // PNG
  if (bytesStartWith(buf, 0, [0xff, 0xd8, 0xff])) return "image"; // JPEG
  if (asciiAt(buf, 0, 4) === "GIF8") return "image"; // GIF
  if (asciiAt(buf, 0, 4) === "RIFF" && asciiAt(buf, 8, 4) === "WEBP")
    return "image"; // WEBP

  if (asciiAt(buf, 4, 4) === "ftyp") return "video"; // MP4/MOV (ISO base media)
  if (bytesStartWith(buf, 0, [0x1a, 0x45, 0xdf, 0xa3])) return "video"; // WEBM/MKV
  if (asciiAt(buf, 0, 4) === "RIFF" && asciiAt(buf, 8, 4) === "AVI ")
    return "video"; // AVI

  if (bytesStartWith(buf, 0, [0x49, 0x44, 0x33])) return "audio"; // MP3 (ID3)
  if (buf.length >= 2 && buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)
    return "audio"; // MP3 frame sync (no ID3 tag)
  if (asciiAt(buf, 0, 4) === "RIFF" && asciiAt(buf, 8, 4) === "WAVE")
    return "audio"; // WAV
  if (asciiAt(buf, 0, 4) === "OggS") return "audio"; // OGG

  if (asciiAt(buf, 0, 5) === "%PDF-") return "pdf"; // PDF

  if (bytesStartWith(buf, 0, [0x50, 0x4b, 0x03, 0x04])) return "office"; // DOCX/ZIP
  if (
    bytesStartWith(buf, 0, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])
  )
    return "office"; // legacy DOC

  return null;
}

/** Used by the presign route, which cannot sniff bytes since the upload goes client -> S3 directly. */
export function isAllowedMimeType(mimeType: string): boolean {
  return mimeType in ALLOWED_MIME_TYPES;
}

export interface UploadValidationResult {
  ok: boolean;
  error?: string;
  family?: FileFamily;
}

export function validateUpload(
  declaredMimeType: string,
  size: number,
  buffer: Buffer,
): UploadValidationResult {
  const family = ALLOWED_MIME_TYPES[declaredMimeType];
  if (!family) {
    return { ok: false, error: `Unsupported file type: ${declaredMimeType}` };
  }

  const maxBytes = MAX_BYTES_BY_FAMILY[family];
  if (size > maxBytes) {
    return {
      ok: false,
      error: `File exceeds the ${Math.round(maxBytes / (1024 * 1024))}MB limit for this file type`,
    };
  }

  const sniffed = sniffFamily(buffer);
  if (sniffed === null || sniffed !== family) {
    return {
      ok: false,
      error: "File content does not match its declared file type",
    };
  }

  return { ok: true, family };
}

/** Non-image/video files should never render inline in a browser tab under the bucket's origin. */
export function contentDispositionFor(family: FileFamily): "inline" | "attachment" {
  return family === "image" || family === "video" ? "inline" : "attachment";
}
