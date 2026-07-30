import { FileSyncState, type FileSyncStatus } from './fileState';

export type StatusListener = (uriString: string, status: FileSyncStatus) => void;

/**
 * Holds one FileSyncState per tracked file URI. Different files are entirely independent —
 * there is no locking/task-queue across files; cross-file concurrency limiting happens inside
 * the injected runPipeline via the RAGFlow-call semaphore, not here.
 */
export class FileStateManager {
  private readonly states = new Map<string, FileSyncState>();

  constructor(
    private readonly debounceMs: number,
    private readonly runPipelineForUri: (uriString: string) => Promise<void>,
    private readonly onStatusChange?: StatusListener,
  ) {}

  private getOrCreate(uriString: string): FileSyncState {
    let state = this.states.get(uriString);
    if (!state) {
      state = new FileSyncState(
        this.debounceMs,
        () => this.runPipelineForUri(uriString),
        (status) => this.onStatusChange?.(uriString, status),
      );
      this.states.set(uriString, state);
    }
    return state;
  }

  onChange(uriString: string): void {
    this.getOrCreate(uriString).onChange();
  }

  /** Used for the activation-time full workspace scan and manual "resync" commands. */
  runNow(uriString: string): void {
    this.getOrCreate(uriString).runNow();
  }

  getStatus(uriString: string): FileSyncStatus | undefined {
    return this.states.get(uriString)?.getStatus();
  }

  getAllStatuses(): Map<string, FileSyncStatus> {
    const out = new Map<string, FileSyncStatus>();
    for (const [uriString, state] of this.states) {
      out.set(uriString, state.getStatus());
    }
    return out;
  }

  async waitUntilAllIdle(): Promise<void> {
    await Promise.all([...this.states.values()].map((s) => s.waitUntilIdle()));
  }

  remove(uriString: string): void {
    this.states.get(uriString)?.dispose();
    this.states.delete(uriString);
  }

  dispose(): void {
    for (const state of this.states.values()) state.dispose();
    this.states.clear();
  }
}
