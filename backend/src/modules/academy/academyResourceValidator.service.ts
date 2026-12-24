import path from "path";
import {
  validateDigitalProductFile,
  type FileValidationResult,
} from "../digital-products/digitalFileValidator.service.js";

const ALLOWED_ACADEMY_EXTENSIONS = new Set([".pdf", ".doc", ".docx"]);

const ALLOWED_ACADEMY_MIMES = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/octet-stream", // Allowed only if binary magic-byte check below passes
]);

const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
  "youtu.be",
]);

/**
 * Validates and normalizes YouTube URLs strictly on the backend.
 * Rejects non-YouTube hosts (Vimeo, direct MP4, arbitrary domains) and invalid video IDs.
 */
export function validateAndNormalizeYouTubeUrl(rawUrl: string): {
  valid: boolean;
  error?: string;
  videoId?: string;
  normalizedUrl?: string;
} {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) {
    return { valid: false, error: "A YouTube video URL is required." };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { valid: false, error: "Invalid video URL format." };
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { valid: false, error: "YouTube URL must use https:// or http://." };
  }

  const host = parsed.hostname.toLowerCase();
  if (!YOUTUBE_HOSTS.has(host)) {
    return {
      valid: false,
      error: "Only approved YouTube video URLs are allowed. External video hosts are not permitted.",
    };
  }

  const pathParts = parsed.pathname.split("/").filter(Boolean);
  let videoId: string | undefined;

  if (host === "youtu.be") {
    videoId = pathParts[0];
  } else {
    videoId =
      parsed.searchParams.get("v") ??
      (["embed", "shorts", "live"].includes(pathParts[0] ?? "") ? pathParts[1] : undefined);
  }

  if (!videoId || !/^[\w-]{11}$/.test(videoId)) {
    return {
      valid: false,
      error: "Unable to extract a valid 11-character YouTube video ID from the URL.",
    };
  }

  return {
    valid: true,
    videoId,
    normalizedUrl: `https://www.youtube.com/watch?v=${videoId}`,
  };
}

/**
 * Validates Academy topic learning resources.
 * Strictly prohibits ZIP archives and restricts uploads to PDF, DOC, and DOCX
 * with full magic-byte and internal structure verification.
 */
export function validateAcademyResourceFile(
  buffer: Buffer,
  originalFilename: string,
  clientMimeType?: string
): FileValidationResult {
  const safeFilename = path.basename(originalFilename || "").trim();
  const ext = path.extname(safeFilename).toLowerCase();

  if (ext === ".zip") {
    return {
      valid: false,
      error: "ZIP archives are prohibited in Hulu Market Academy. Upload PDF, DOC, or DOCX files only.",
    };
  }

  if (!ALLOWED_ACADEMY_EXTENSIONS.has(ext)) {
    return {
      valid: false,
      error: `Format '${ext || "unknown"}' is not permitted for Academy resources. Allowed formats: PDF, DOC, DOCX.`,
    };
  }

  if (clientMimeType) {
    const normalizedMime = clientMimeType.toLowerCase().split(";")[0].trim();
    if (normalizedMime === "application/zip" || normalizedMime === "application/x-zip-compressed") {
      return {
        valid: false,
        error: "ZIP MIME type is prohibited in Hulu Market Academy.",
      };
    }
    if (!ALLOWED_ACADEMY_MIMES.has(normalizedMime)) {
      return {
        valid: false,
        error: `Unsupported MIME type '${clientMimeType}'. Allowed formats: PDF, DOC, DOCX.`,
      };
    }
  }

  return validateDigitalProductFile(buffer, safeFilename, clientMimeType);
}
