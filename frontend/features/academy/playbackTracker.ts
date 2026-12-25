export type PlaybackState = "unstarted" | "playing" | "paused" | "buffering" | "ended";

export type IntervalPair = [number, number];

/**
 * Pure client-side playback coverage tracker.
 * - Counts ONLY continuous playing time (ignores paused, buffering, and unstarted states).
 * - Detects seeks (>3.5s jump) and closes the previous segment without counting skipped gaps.
 * - Handles invalid or not-yet-initialized video duration safely.
 */
export class PlaybackCoverageTracker {
  private durationSeconds = 0;
  private state: PlaybackState = "unstarted";
  private segmentStart: number | null = null;
  private lastPosition = 0;
  private pendingIntervals: IntervalPair[] = [];

  setDuration(duration: number): void {
    if (Number.isFinite(duration) && duration > 0) {
      this.durationSeconds = duration;
    }
  }

  getDuration(): number {
    return this.durationSeconds;
  }

  getLastPosition(): number {
    return this.lastPosition;
  }

  onStateChange(nextState: PlaybackState, currentTime: number): void {
    const safeTime = Number.isFinite(currentTime) && currentTime >= 0 ? currentTime : this.lastPosition;

    if (this.state === "playing" && nextState !== "playing") {
      this.closeSegment(safeTime);
    }

    if (nextState === "playing" && this.durationSeconds > 0) {
      this.segmentStart = safeTime;
    }

    this.state = nextState;
    this.lastPosition = safeTime;
  }

  onTick(currentTime: number): void {
    if (!Number.isFinite(currentTime) || currentTime < 0 || this.durationSeconds <= 0) {
      return;
    }

    if (this.state !== "playing") {
      this.lastPosition = currentTime;
      return;
    }

    // Detect seek jump (> 3.5s forward or backward)
    if (this.segmentStart !== null && Math.abs(currentTime - this.lastPosition) > 3.5) {
      this.closeSegment(this.lastPosition);
      this.segmentStart = currentTime;
    } else if (this.segmentStart === null) {
      this.segmentStart = currentTime;
    }

    this.lastPosition = currentTime;
  }

  private closeSegment(endTime: number): void {
    if (this.segmentStart === null || this.durationSeconds <= 0) {
      this.segmentStart = null;
      return;
    }
    const start = Math.max(0, Math.min(this.segmentStart, this.durationSeconds));
    const end = Math.max(0, Math.min(endTime, this.durationSeconds));
    if (end - start >= 0.5 && end - start <= 60) {
      this.pendingIntervals.push([Number(start.toFixed(2)), Number(end.toFixed(2))]);
    }
    this.segmentStart = null;
  }

  /**
   * Collects pending intervals for a throttled backend sync.
   * If currently playing, splits cleanly at `currentTime` so playback continues smoothly.
   */
  drainForSync(currentTime?: number): {
    durationSeconds: number;
    lastPositionSeconds: number;
    intervals: IntervalPair[];
  } | null {
    if (this.durationSeconds <= 0) return null;

    const nowTime =
      currentTime !== undefined && Number.isFinite(currentTime) && currentTime >= 0
        ? currentTime
        : this.lastPosition;

    if (this.state === "playing") {
      this.closeSegment(nowTime);
      this.segmentStart = nowTime;
    }

    this.lastPosition = nowTime;
    if (this.pendingIntervals.length === 0 && nowTime <= 0) {
      return null;
    }

    const drained = [...this.pendingIntervals];
    this.pendingIntervals = [];

    return {
      durationSeconds: Number(this.durationSeconds.toFixed(2)),
      lastPositionSeconds: Number(Math.min(nowTime, this.durationSeconds).toFixed(2)),
      intervals: drained,
    };
  }

  /**
   * Re-queues intervals if a network sync request fails.
   */
  requeueFailedIntervals(intervals: IntervalPair[]): void {
    if (intervals.length > 0) {
      this.pendingIntervals = [...intervals, ...this.pendingIntervals].slice(0, 150);
    }
  }
}
