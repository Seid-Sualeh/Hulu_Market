export type CourseVideoSource =
  | { kind: "youtube" | "vimeo" | "file"; src: string }
  | { kind: "external"; src: string };

const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
  "youtu.be",
]);

const VIMEO_HOSTS = new Set([
  "vimeo.com",
  "www.vimeo.com",
  "player.vimeo.com",
]);

export function resolveCourseVideoSource(rawUrl: string): CourseVideoSource | null {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return null;
  }

  if (YOUTUBE_HOSTS.has(url.hostname)) {
    const pathParts = url.pathname.split("/").filter(Boolean);
    const videoId =
      url.hostname === "youtu.be"
        ? pathParts[0]
        : url.searchParams.get("v") ??
          (["embed", "shorts", "live"].includes(pathParts[0] ?? "")
            ? pathParts[1]
            : undefined);

    if (videoId && /^[\w-]{11}$/.test(videoId)) {
      return {
        kind: "youtube",
        src: `https://www.youtube-nocookie.com/embed/${videoId}`,
      };
    }
  }

  if (VIMEO_HOSTS.has(url.hostname)) {
    const pathParts = url.pathname.split("/").filter(Boolean);
    const videoId =
      url.hostname === "player.vimeo.com"
        ? pathParts[0] === "video"
          ? pathParts[1]
          : undefined
        : pathParts[0];

    if (videoId && /^\d+$/.test(videoId)) {
      return {
        kind: "vimeo",
        src: `https://player.vimeo.com/video/${videoId}`,
      };
    }
  }

  if (/\.(mp4|webm|ogv|ogg)$/i.test(url.pathname)) {
    return { kind: "file", src: url.href };
  }

  return { kind: "external", src: url.href };
}
