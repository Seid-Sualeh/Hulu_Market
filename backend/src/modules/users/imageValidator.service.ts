import path from "path";

export const MAX_PROFILE_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB
export const MIN_PROFILE_PHOTO_BYTES = 24;
const MAX_IMAGE_DIMENSION = 16384;

export interface ImageValidationResult {
  valid: boolean;
  error?: string;
  sanitizedFilename?: string;
  detectedFormat?: "JPEG" | "PNG" | "WEBP";
  verifiedMimeType?: "image/jpeg" | "image/png" | "image/webp";
  ext?: ".jpg" | ".png" | ".webp";
}

const ALLOWED_IMAGE_EXTENSIONS: Record<
  string,
  { format: "JPEG" | "PNG" | "WEBP"; mime: "image/jpeg" | "image/png" | "image/webp"; ext: ".jpg" | ".png" | ".webp" }
> = {
  ".jpg": { format: "JPEG", mime: "image/jpeg", ext: ".jpg" },
  ".jpeg": { format: "JPEG", mime: "image/jpeg", ext: ".jpg" },
  ".png": { format: "PNG", mime: "image/png", ext: ".png" },
  ".webp": { format: "WEBP", mime: "image/webp", ext: ".webp" },
};

function normalizeMime(mimeType: string): string {
  const clean = (mimeType || "").split(";")[0].trim().toLowerCase();
  if (clean === "image/jpg") return "image/jpeg";
  return clean;
}

function hasTextMarkupPrefix(buffer: Buffer): boolean {
  const sample = buffer
    .subarray(0, Math.min(buffer.length, 256))
    .toString("utf8")
    .trimStart()
    .toLowerCase();

  return (
    sample.startsWith("<!doctype") ||
    sample.startsWith("<html") ||
    sample.startsWith("<svg") ||
    sample.startsWith("<script") ||
    sample.startsWith("<?xml") ||
    sample.startsWith("<?php")
  );
}

function validatePngStructure(buffer: Buffer): { valid: boolean; error?: string } {
  // Minimum PNG: 8-byte signature + 25-byte IHDR + 12-byte IEND
  if (buffer.length < 45) {
    return { valid: false, error: "Corrupted PNG file: file is too small to be a valid PNG image." };
  }

  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; i < sig.length; i++) {
    if (buffer[i] !== sig[i]) {
      return { valid: false, error: "Invalid PNG image: file signature does not match." };
    }
  }

  const ihdrLen = buffer.readUInt32BE(8);
  const ihdrType = buffer.subarray(12, 16).toString("ascii");
  if (ihdrLen !== 13 || ihdrType !== "IHDR") {
    return { valid: false, error: "Invalid PNG image: missing or malformed IHDR header." };
  }

  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  if (width < 1 || height < 1 || width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION) {
    return { valid: false, error: "Invalid PNG image: image dimensions are invalid or exceed limits." };
  }

  const bitDepth = buffer[24];
  const colorType = buffer[25];
  const validBitDepths = new Set([1, 2, 4, 8, 16]);
  const validColorTypes = new Set([0, 2, 3, 4, 6]);
  if (!validBitDepths.has(bitDepth) || !validColorTypes.has(colorType)) {
    return { valid: false, error: "Invalid PNG image: unsupported color or bit depth header." };
  }

  if (!buffer.includes(Buffer.from("IDAT", "ascii"))) {
    return { valid: false, error: "Invalid PNG image: missing pixel data (IDAT)." };
  }

  return { valid: true };
}

function validateJpegStructure(buffer: Buffer): { valid: boolean; error?: string } {
  if (buffer.length < 32 || buffer[0] !== 0xff || buffer[1] !== 0xd8 || buffer[2] !== 0xff) {
    return { valid: false, error: "Invalid JPEG image: file signature does not match." };
  }

  let offset = 2;
  let foundSof = false;
  let foundSos = false;

  const sofMarkers = new Set([
    0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
  ]);

  while (offset < buffer.length - 1) {
    if (buffer[offset] !== 0xff) {
      return { valid: false, error: "Malformed JPEG image: invalid marker structure." };
    }

    // Skip fill 0xFF bytes
    while (offset < buffer.length && buffer[offset] === 0xff) {
      offset++;
    }
    if (offset >= buffer.length) break;

    const marker = buffer[offset];
    offset++;

    // EOI or standalone markers without length
    if (marker === 0xd9) {
      break;
    }
    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      continue;
    }

    if (offset + 2 > buffer.length) {
      return { valid: false, error: "Truncated JPEG image: incomplete marker segment." };
    }

    const segmentLength = buffer.readUInt16BE(offset);
    if (segmentLength < 2 || offset + segmentLength > buffer.length) {
      return { valid: false, error: "Malformed JPEG image: invalid segment length." };
    }

    if (sofMarkers.has(marker)) {
      if (segmentLength < 8) {
        return { valid: false, error: "Malformed JPEG image: invalid frame header." };
      }
      const precision = buffer[offset + 2];
      const height = buffer.readUInt16BE(offset + 3);
      const width = buffer.readUInt16BE(offset + 5);
      if (
        precision < 8 ||
        precision > 16 ||
        width < 1 ||
        height < 1 ||
        width > MAX_IMAGE_DIMENSION ||
        height > MAX_IMAGE_DIMENSION
      ) {
        return { valid: false, error: "Invalid JPEG image: invalid frame dimensions." };
      }
      foundSof = true;
    }

    if (marker === 0xda) {
      // Start of Scan: image scan stream begins here
      foundSos = true;
      break;
    }

    offset += segmentLength;
  }

  if (!foundSof || !foundSos) {
    return { valid: false, error: "Invalid JPEG image: missing image frame or scan data." };
  }

  return { valid: true };
}

function validateWebpStructure(buffer: Buffer): { valid: boolean; error?: string } {
  if (buffer.length < 24) {
    return { valid: false, error: "Corrupted WebP file: file is too small." };
  }

  const riff = buffer.subarray(0, 4).toString("ascii");
  const webp = buffer.subarray(8, 12).toString("ascii");
  if (riff !== "RIFF" || webp !== "WEBP") {
    return { valid: false, error: "Invalid WebP image: RIFF/WEBP signature mismatch." };
  }

  const chunkHeader = buffer.subarray(12, 16).toString("ascii");
  if (chunkHeader !== "VP8 " && chunkHeader !== "VP8L" && chunkHeader !== "VP8X") {
    return { valid: false, error: "Invalid WebP image: missing VP8 bitstream chunk." };
  }

  if (chunkHeader === "VP8 " && buffer.length >= 30) {
    // Keyframe marker 0x9d 0x01 0x2a at offset 23..25
    if (buffer[23] !== 0x9d || buffer[24] !== 0x01 || buffer[25] !== 0x2a) {
      return { valid: false, error: "Invalid WebP VP8 image: keyframe signature mismatch." };
    }
    const width = buffer.readUInt16LE(26) & 0x3fff;
    const height = buffer.readUInt16LE(28) & 0x3fff;
    if (width < 1 || height < 1 || width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION) {
      return { valid: false, error: "Invalid WebP image: invalid dimensions." };
    }
  } else if (chunkHeader === "VP8L" && buffer.length >= 25) {
    if (buffer[20] !== 0x2f) {
      return { valid: false, error: "Invalid WebP VP8L image: signature mismatch." };
    }
    const b0 = buffer[21];
    const b1 = buffer[22];
    const b2 = buffer[23];
    const b3 = buffer[24];
    const width = 1 + (b0 | ((b1 & 0x3f) << 8));
    const height = 1 + (((b1 & 0xc0) >> 6) | (b2 << 2) | ((b3 & 0x0f) << 10));
    if (width < 1 || height < 1 || width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION) {
      return { valid: false, error: "Invalid WebP image: invalid dimensions." };
    }
  } else if (chunkHeader === "VP8X" && buffer.length >= 30) {
    const width = 1 + (buffer[24] | (buffer[25] << 8) | (buffer[26] << 16));
    const height = 1 + (buffer[27] | (buffer[28] << 8) | (buffer[29] << 16));
    if (width < 1 || height < 1 || width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION) {
      return { valid: false, error: "Invalid WebP image: invalid dimensions." };
    }
  }

  return { valid: true };
}

/**
 * Strictly validates an uploaded profile photo buffer:
 * - File size bounds
 * - Extension whitelist (.jpg, .jpeg, .png, .webp)
 * - MIME type whitelist and extension-to-MIME consistency
 * - Rejects HTML/SVG/script payloads
 * - Validates actual image binary headers, dimensions, and frame/pixel structure
 */
export function validateProfileImageFile(
  buffer: Buffer,
  originalFilename: string,
  mimeType: string
): ImageValidationResult {
  if (!buffer || !Buffer.isBuffer(buffer)) {
    return { valid: false, error: "Invalid file payload." };
  }

  if (buffer.length < MIN_PROFILE_PHOTO_BYTES) {
    return { valid: false, error: "Uploaded file is empty or too small to be a valid image." };
  }

  if (buffer.length > MAX_PROFILE_PHOTO_BYTES) {
    return {
      valid: false,
      error: `Image size exceeds the maximum permitted limit of ${Math.round(MAX_PROFILE_PHOTO_BYTES / (1024 * 1024))} MB.`,
    };
  }

  const baseName = path.basename((originalFilename || "avatar").trim()).replace(/[^\w.\- ]+/g, "_");
  const ext = path.extname(baseName).toLowerCase();
  const extRule = ALLOWED_IMAGE_EXTENSIONS[ext];

  if (!extRule) {
    return {
      valid: false,
      error: "Unsupported file type. Only JPG, JPEG, PNG, and WEBP images are allowed.",
    };
  }

  const normalizedMime = normalizeMime(mimeType);
  if (normalizedMime !== extRule.mime) {
    return {
      valid: false,
      error: `MIME type '${mimeType || "unknown"}' does not match file extension '${ext}'.`,
    };
  }

  if (hasTextMarkupPrefix(buffer)) {
    return {
      valid: false,
      error: "Security restriction: markup or script content is not allowed in image uploads.",
    };
  }

  let structureCheck: { valid: boolean; error?: string };
  if (extRule.format === "PNG") {
    structureCheck = validatePngStructure(buffer);
  } else if (extRule.format === "JPEG") {
    structureCheck = validateJpegStructure(buffer);
  } else {
    structureCheck = validateWebpStructure(buffer);
  }

  if (!structureCheck.valid) {
    return {
      valid: false,
      error: structureCheck.error || "Invalid image content.",
    };
  }

  return {
    valid: true,
    sanitizedFilename: baseName,
    detectedFormat: extRule.format,
    verifiedMimeType: extRule.mime,
    ext: extRule.ext,
  };
}
