"use client";

import React, { useEffect, useRef, useState } from "react";
import { fetchBackend } from "@/lib/api";
import { PlaybackCoverageTracker, type PlaybackState } from "./playbackTracker";

interface YTPlayerInstance {
  getDuration: () => number;
  getCurrentTime: () => number;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  destroy: () => void;
}

interface YTEvent {
  data: number;
  target: YTPlayerInstance;
}

interface YTGlobal {
  Player: new (
    element: HTMLElement,
    config: {
      videoId: string;
      playerVars?: Record<string, number | string>;
      events?: {
        onReady?: (e: YTEvent) => void;
        onStateChange?: (e: YTEvent) => void;
      };
    }
  ) => YTPlayerInstance;
  PlayerState: {
    UNSTARTED: number;
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YTGlobal;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<YTGlobal> | null = null;

function loadYouTubeIframeApi(): Promise<YTGlobal> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Browser only"));
  }
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) {
    return ytApiPromise;
  }
  ytApiPromise = new Promise<YTGlobal>((resolve) => {
    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prevReady === "function") prevReady();
      if (window.YT) resolve(window.YT);
    };
    const existing = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    if (!existing) {
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      document.head.appendChild(script);
    }
  });
  return ytApiPromise;
}

function mapYTState(stateCode: number, YT: YTGlobal): PlaybackState {
  if (stateCode === YT.PlayerState.PLAYING) return "playing";
  if (stateCode === YT.PlayerState.PAUSED) return "paused";
  if (stateCode === YT.PlayerState.BUFFERING) return "buffering";
  if (stateCode === YT.PlayerState.ENDED) return "ended";
  return "unstarted";
}

interface TrackedYouTubePlayerProps {
  courseId: number;
  videoId: number;
  youtubeVideoId: string;
  title: string;
  initialPositionSeconds?: number;
  initialIsWatched?: boolean;
  initialCompletionPercent?: number;
  onProgressUpdated?: (progress: {
    videoId: number;
    isWatched: boolean;
    completionPercent: number;
    lastPositionSeconds: number;
  }) => void;
}

export default function TrackedYouTubePlayer({
  courseId,
  videoId,
  youtubeVideoId,
  title,
  initialPositionSeconds = 0,
  initialIsWatched = false,
  initialCompletionPercent = 0,
  onProgressUpdated,
}: TrackedYouTubePlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const trackerRef = useRef<PlaybackCoverageTracker>(new PlaybackCoverageTracker());
  const inFlightRef = useRef(false);
  const mountedRef = useRef(true);

  const [isWatched, setIsWatched] = useState(initialIsWatched);
  const [completionPercent, setCompletionPercent] = useState(initialCompletionPercent);
  const [apiFailed, setApiFailed] = useState(false);

  useEffect(() => {
    setIsWatched(initialIsWatched);
    setCompletionPercent(initialCompletionPercent);
  }, [initialIsWatched, initialCompletionPercent, videoId]);

  useEffect(() => {
    mountedRef.current = true;
    const tracker = new PlaybackCoverageTracker();
    trackerRef.current = tracker;
    let tickTimer: ReturnType<typeof setInterval> | null = null;
    let syncTimer: ReturnType<typeof setInterval> | null = null;

    const flushProgress = async (forcePosition?: number) => {
      if (inFlightRef.current) return;
      const payload = tracker.drainForSync(forcePosition);
      if (!payload) return;

      inFlightRef.current = true;
      try {
        const res = await fetchBackend(`/academy/learn/${courseId}/videos/${videoId}/progress`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            durationSeconds: payload.durationSeconds,
            lastPositionSeconds: payload.lastPositionSeconds,
            watchedIntervals: payload.intervals,
            clientUpdatedAtMs: Date.now(),
          }),
        });
        if (!res.ok) {
          tracker.requeueFailedIntervals(payload.intervals);
          return;
        }
        const data = await res.json();
        if (data.progress && mountedRef.current) {
          const nextWatched = Boolean(data.progress.isWatched);
          const nextPct = Number(data.progress.completionPercent || 0);
          setIsWatched(nextWatched);
          setCompletionPercent(nextPct);
          onProgressUpdated?.({
            videoId,
            isWatched: nextWatched,
            completionPercent: nextPct,
            lastPositionSeconds: Number(data.progress.lastPositionSeconds || 0),
          });
        }
      } catch {
        tracker.requeueFailedIntervals(payload.intervals);
      } finally {
        inFlightRef.current = false;
      }
    };

    loadYouTubeIframeApi()
      .then((YT) => {
        if (!mountedRef.current || !containerRef.current) return;
        const player = new YT.Player(containerRef.current, {
          videoId: youtubeVideoId,
          playerVars: {
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            start: initialPositionSeconds > 5 ? Math.floor(initialPositionSeconds) : 0,
          },
          events: {
            onReady: (e) => {
              const dur = e.target.getDuration();
              if (dur > 0) tracker.setDuration(dur);
              if (initialPositionSeconds > 5 && dur > 0 && initialPositionSeconds < dur - 5) {
                e.target.seekTo(initialPositionSeconds, true);
              }
            },
            onStateChange: (e) => {
              const dur = e.target.getDuration();
              if (dur > 0) tracker.setDuration(dur);
              const cur = e.target.getCurrentTime();
              const nextState = mapYTState(e.data, YT);
              tracker.onStateChange(nextState, cur);
              if (nextState === "paused" || nextState === "ended") {
                void flushProgress(cur);
              }
            },
          },
        });
        playerRef.current = player;

        // Sample playback position every 1s locally (no network call)
        tickTimer = setInterval(() => {
          try {
            const p = playerRef.current;
            if (!p) return;
            const dur = p.getDuration();
            if (dur > 0) tracker.setDuration(dur);
            tracker.onTick(p.getCurrentTime());
          } catch {}
        }, 1000);

        // Throttled backend sync every 12s
        syncTimer = setInterval(() => {
          try {
            const cur = playerRef.current?.getCurrentTime();
            void flushProgress(cur);
          } catch {}
        }, 12000);
      })
      .catch(() => {
        if (mountedRef.current) setApiFailed(true);
      });

    return () => {
      mountedRef.current = false;
      if (tickTimer) clearInterval(tickTimer);
      if (syncTimer) clearInterval(syncTimer);
      try {
        const cur = playerRef.current?.getCurrentTime();
        void flushProgress(cur);
      } catch {}
      try {
        playerRef.current?.destroy();
      } catch {}
      playerRef.current = null;
    };
  }, [courseId, videoId, youtubeVideoId, initialPositionSeconds, onProgressUpdated]);

  return (
    <div className="rounded-2xl border-4 border-[#D4AF37] bg-[#17212D] p-2 shadow-[0_0_18px_rgba(212,175,55,0.16)] sm:p-3">
      <div className="w-full">
        <div className="flex items-center justify-between gap-3 rounded-t-[14px] border-b border-[#263342] bg-[#0B0F17] px-3 py-3 text-sm font-semibold text-white">
          <span className="truncate">{title}</span>
          <span
            className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
              isWatched
                ? "bg-[#159B87]/20 text-[#38D4BC] border border-[#159B87]/40"
                : "bg-rose-500/15 text-rose-300 border border-rose-500/35"
            }`}
          >
            {isWatched ? "Watched" : `Unwatched (${Math.round(completionPercent)}%)`}
          </span>
        </div>
        <div className="aspect-video overflow-hidden rounded-b-[18px] bg-black">
          {apiFailed ? (
            <iframe
              src={`https://www.youtube-nocookie.com/embed/${youtubeVideoId}`}
              title={title}
              className="size-full border-0"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              referrerPolicy="strict-origin-when-cross-origin"
              allowFullScreen
            />
          ) : (
            <div ref={containerRef} className="size-full" />
          )}
        </div>
      </div>
    </div>
  );
}
