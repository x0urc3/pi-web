import type { PluginPeer } from "@jmfederico/pi-web/plugin-api";
import { parseSystemMetricsSnapshot, SYSTEM_METRICS_OPERATION, type SystemMetricsSnapshot } from "../systemMetricsContract.js";

export interface SystemMetricsClientState {
  readonly snapshot: SystemMetricsSnapshot | undefined;
  /** Reason the most recent refresh failed, or undefined after a successful refresh. */
  readonly failure: string | undefined;
}

const POLL_INTERVAL_MS = 2_000;

/**
 * Polls the plugin's own server entry for host utilization and keeps the latest
 * snapshot for the status bar chip.
 */
export class SystemMetricsClient {
  private peer: PluginPeer | undefined;
  private timer: ReturnType<typeof setInterval> | undefined;
  private snapshot: SystemMetricsSnapshot | undefined;
  private failure: string | undefined;
  private reportedFailure = false;
  private readonly listeners = new Set<() => void>();

  /** Latest known state; a failed refresh keeps the last good snapshot. */
  get state(): SystemMetricsClientState {
    return { snapshot: this.snapshot, failure: this.failure };
  }

  /** Points the client at the server entry of the machine the chip renders. */
  connect(peer: PluginPeer | undefined): void {
    if (peer === this.peer) return;
    this.peer = peer;
    if (peer === undefined) return;
    this.ensurePolling();
    void this.refresh();
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  dispose(): void {
    if (this.timer !== undefined) clearInterval(this.timer);
    this.timer = undefined;
    this.peer = undefined;
    this.listeners.clear();
  }

  private ensurePolling(): void {
    if (this.timer !== undefined) return;
    this.timer = setInterval(() => { void this.refresh(); }, POLL_INTERVAL_MS);
  }

  private async refresh(): Promise<void> {
    const peer = this.peer;
    if (peer?.request === undefined) return;
    try {
      const response = await peer.request(SYSTEM_METRICS_OPERATION, null);
      this.snapshot = parseSystemMetricsSnapshot(response);
      this.failure = undefined;
      this.reportedFailure = false;
    } catch (error) {
      this.failure = error instanceof Error ? error.message : String(error);
      // One report per failure streak; the poll continues so the chip recovers.
      if (!this.reportedFailure) {
        this.reportedFailure = true;
        console.warn(`PI WEB system metrics refresh failed: ${this.failure}`);
      }
    }
    for (const listener of [...this.listeners]) listener();
  }
}
