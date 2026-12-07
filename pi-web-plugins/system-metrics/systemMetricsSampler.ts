import type { SystemMetricsSnapshot } from "./systemMetricsContract.js";

export interface CpuTimesSample {
  /** Cumulative idle time of one core. */
  readonly idle: number;
  /** Cumulative total time of one core. */
  readonly total: number;
}

export interface MemorySample {
  readonly usedBytes: number;
  readonly totalBytes: number;
}

/** Host readings the sampler needs; the operating system supplies one implementation. */
export interface SystemMetricsReader {
  readCpuTimes(): readonly CpuTimesSample[];
  readMemory(): Promise<MemorySample>;
  /** Null where the host does not report load averages. */
  readLoadAverage(): readonly [number, number, number] | null;
}

export interface SystemMetricsSamplerOptions {
  readonly intervalMs?: number;
  readonly now?: () => number;
  /** Reports a failed reading; the sampler keeps the previous snapshot. */
  readonly onError?: (error: unknown) => void;
}

const DEFAULT_INTERVAL_MS = 2_000;

/** Sampled host utilization the server entry serves to its browser half. */
export interface SystemMetricsSource {
  start(): void;
  stop(): void;
  /** Latest sample, or undefined before the first one completes. */
  snapshot(): SystemMetricsSnapshot | undefined;
}

/**
 * Samples host utilization on a fixed interval and keeps the latest snapshot.
 * CPU utilization needs two readings, so the first snapshot reports no percentage.
 */
export class SystemMetricsSampler implements SystemMetricsSource {
  private readonly reader: SystemMetricsReader;
  private readonly intervalMs: number;
  private readonly now: () => number;
  private readonly onError: (error: unknown) => void;
  private timer: ReturnType<typeof setInterval> | undefined;
  private previousCpuTimes: readonly CpuTimesSample[] | undefined;
  private latest: SystemMetricsSnapshot | undefined;
  private sampling = false;
  private reportedFailure = false;

  constructor(reader: SystemMetricsReader, options: SystemMetricsSamplerOptions = {}) {
    this.reader = reader;
    this.intervalMs = options.intervalMs ?? DEFAULT_INTERVAL_MS;
    this.now = options.now ?? (() => Date.now());
    this.onError = options.onError ?? ((error: unknown) => {
      console.warn(`PI WEB system metrics sampling failed: ${error instanceof Error ? error.message : String(error)}`);
    });
  }

  start(): void {
    if (this.timer !== undefined) return;
    void this.sample();
    this.timer = setInterval(() => { void this.sample(); }, this.intervalMs);
  }

  stop(): void {
    if (this.timer === undefined) return;
    clearInterval(this.timer);
    this.timer = undefined;
  }

  /** Latest sample, or undefined before the first one completes. */
  snapshot(): SystemMetricsSnapshot | undefined {
    return this.latest;
  }

  private async sample(): Promise<void> {
    // A slow reading must not overlap the next one; overlapping samples would
    // measure overlapping intervals instead of consecutive ones.
    if (this.sampling) return;
    this.sampling = true;
    try {
      const cpuTimes = this.reader.readCpuTimes();
      const cpuPercent = this.previousCpuTimes === undefined ? null : cpuUtilization(this.previousCpuTimes, cpuTimes);
      this.previousCpuTimes = cpuTimes;
      const memory = await this.reader.readMemory();
      this.latest = {
        cpuPercent,
        cpuCores: cpuTimes.length,
        loadAverage: this.reader.readLoadAverage(),
        memoryUsedBytes: memory.usedBytes,
        memoryTotalBytes: memory.totalBytes,
        memoryPercent: memory.totalBytes > 0 ? (memory.usedBytes / memory.totalBytes) * 100 : null,
        sampledAt: this.now(),
      };
      this.reportedFailure = false;
    } catch (error) {
      // One report per failure streak; the previous snapshot stays visible.
      if (!this.reportedFailure) {
        this.reportedFailure = true;
        this.onError(error);
      }
    } finally {
      this.sampling = false;
    }
  }
}

/** Share of all cores in use between two readings, or null when it cannot be measured. */
export function cpuUtilization(previous: readonly CpuTimesSample[], current: readonly CpuTimesSample[]): number | null {
  const cores = Math.min(previous.length, current.length);
  if (cores === 0) return null;
  let idleDelta = 0;
  let totalDelta = 0;
  for (let index = 0; index < cores; index += 1) {
    const before = previous[index];
    const after = current[index];
    if (before === undefined || after === undefined) return null;
    const total = after.total - before.total;
    if (total <= 0) return null;
    idleDelta += after.idle - before.idle;
    totalDelta += total;
  }
  if (totalDelta <= 0) return null;
  const used = 1 - idleDelta / totalDelta;
  return Math.min(100, Math.max(0, used * 100));
}
