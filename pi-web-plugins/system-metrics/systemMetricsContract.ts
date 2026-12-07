/** Peer operation that returns the latest host utilization sample. */
export const SYSTEM_METRICS_OPERATION = "system.metrics";

export interface SystemMetricsSnapshot {
  /** Share of all cores in use, or null before the second sample. */
  readonly cpuPercent: number | null;
  /** Number of logical cores the host reports. */
  readonly cpuCores: number;
  /** One, five, and fifteen minute load averages; null where the host does not report them. */
  readonly loadAverage: readonly [number, number, number] | null;
  readonly memoryUsedBytes: number;
  readonly memoryTotalBytes: number;
  /** Share of host memory in use, or null when the host reports no total. */
  readonly memoryPercent: number | null;
  /** Sample time as epoch milliseconds. */
  readonly sampledAt: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isPercent(value: unknown): value is number | null {
  return value === null || (isFiniteNumber(value) && value >= 0 && value <= 100);
}

function isLoadAverage(value: unknown): value is readonly [number, number, number] | null {
  if (value === null) return true;
  return Array.isArray(value) && value.length === 3 && value.every((entry) => isFiniteNumber(entry));
}

/** Validates one peer response before the browser renders it. */
export function parseSystemMetricsSnapshot(value: unknown): SystemMetricsSnapshot {
  if (!isRecord(value)) throw new Error("System metrics response must be an object");
  const { cpuPercent, cpuCores, loadAverage, memoryUsedBytes, memoryTotalBytes, memoryPercent, sampledAt } = value;
  if (!isPercent(cpuPercent)) throw new Error("System metrics response has an invalid CPU percentage");
  if (!isFiniteNumber(cpuCores) || cpuCores < 0) throw new Error("System metrics response has an invalid CPU core count");
  if (!isLoadAverage(loadAverage)) throw new Error("System metrics response has an invalid load average");
  if (!isFiniteNumber(memoryUsedBytes) || memoryUsedBytes < 0) throw new Error("System metrics response has an invalid memory usage");
  if (!isFiniteNumber(memoryTotalBytes) || memoryTotalBytes < 0) throw new Error("System metrics response has an invalid memory total");
  if (!isPercent(memoryPercent)) throw new Error("System metrics response has an invalid memory percentage");
  if (!isFiniteNumber(sampledAt)) throw new Error("System metrics response has an invalid sample time");
  return {
    cpuPercent,
    cpuCores,
    loadAverage,
    memoryUsedBytes,
    memoryTotalBytes,
    memoryPercent,
    sampledAt,
  };
}
