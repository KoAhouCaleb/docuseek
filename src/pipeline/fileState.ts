export type FileSyncPhase = 'idle' | 'debouncing' | 'running';

export interface FileSyncStatus {
  phase: FileSyncPhase;
  dirty: boolean;
  lastError: Error | undefined;
  lastSyncedAt: number | undefined;
}

/**
 * Per-file debounce/dirty state machine (spec §3.1). Guarantees the pipeline eventually runs
 * against the latest saved state of a file regardless of how fast edits arrive relative to
 * pipeline duration or debounce window. The debounce timer is purely a "reduce redundant
 * work" optimization; correctness comes entirely from the dirty flag and the invariant that
 * `runPipeline` is never invoked twice concurrently for the same file.
 */
export class FileSyncState {
  private phase: FileSyncPhase = 'idle';
  private dirty = false;
  private debounceTimer: ReturnType<typeof setTimeout> | undefined;
  private lastError: Error | undefined;
  private lastSyncedAt: number | undefined;
  private inFlightRun: Promise<void> | undefined;

  constructor(
    private readonly debounceMs: number,
    private readonly runPipeline: () => Promise<void>,
    private readonly onStatusChange?: (status: FileSyncStatus) => void,
  ) {}

  /** Call on every change event (file save, or a synthetic kick e.g. on activation scan). */
  onChange(): void {
    if (this.phase === 'idle') {
      this.phase = 'debouncing';
      this.armTimer();
    } else if (this.phase === 'debouncing') {
      this.armTimer();
    } else {
      // running — don't preempt, just remember we need another pass afterward.
      this.dirty = true;
    }
    this.emitStatus();
  }

  /** Skips the debounce wait and runs immediately if idle/debouncing; otherwise marks dirty. */
  runNow(): void {
    if (this.phase === 'running') {
      this.dirty = true;
      this.emitStatus();
      return;
    }
    clearTimeout(this.debounceTimer);
    this.startRun();
  }

  private armTimer(): void {
    clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => this.settle(), this.debounceMs);
  }

  private settle(): void {
    if (this.phase !== 'debouncing') return;
    this.startRun();
  }

  private startRun(): void {
    this.phase = 'running';
    this.emitStatus();

    this.inFlightRun = this.runPipeline()
      .then(() => {
        this.lastError = undefined;
        this.lastSyncedAt = Date.now();
      })
      .catch((err: unknown) => {
        this.lastError = err instanceof Error ? err : new Error(String(err));
      })
      .finally(() => {
        this.inFlightRun = undefined;
        this.onRunComplete();
      });
  }

  private onRunComplete(): void {
    if (this.dirty) {
      this.dirty = false;
      this.startRun(); // no debounce wait — we already know it's stale
    } else {
      this.phase = 'idle';
    }
    this.emitStatus();
  }

  getStatus(): FileSyncStatus {
    return { phase: this.phase, dirty: this.dirty, lastError: this.lastError, lastSyncedAt: this.lastSyncedAt };
  }

  /** Resolves once any currently in-flight (and any dirty-triggered follow-up) run finishes. */
  async waitUntilIdle(): Promise<void> {
    while (this.inFlightRun) {
      await this.inFlightRun;
    }
  }

  private emitStatus(): void {
    this.onStatusChange?.(this.getStatus());
  }

  dispose(): void {
    clearTimeout(this.debounceTimer);
  }
}
