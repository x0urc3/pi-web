import { readFile } from "node:fs/promises";
import { cpus, freemem, loadavg, totalmem } from "node:os";
import type { CpuTimesSample, MemorySample, SystemMetricsReader } from "./systemMetricsSampler.js";

/** Reads host utilization from the operating system. */
export function createNodeSystemMetricsReader(): SystemMetricsReader {
  return {
    readCpuTimes: () => cpus().map((cpu) => {
      const times = cpu.times;
      return {
        idle: times.idle,
        total: times.user + times.nice + times.sys + times.idle + times.irq,
      } satisfies CpuTimesSample;
    }),
    readMemory: async () => {
      const totalBytes = totalmem();
      const availableBytes = await readAvailableMemory();
      return { usedBytes: Math.max(0, totalBytes - availableBytes), totalBytes } satisfies MemorySample;
    },
    readLoadAverage: () => {
      // Windows reports zeroed load averages; report none rather than a false reading.
      if (process.platform === "win32") return null;
      const averages = loadavg();
      const [one, five, fifteen] = averages;
      if (one === undefined || five === undefined || fifteen === undefined) return null;
      return [one, five, fifteen];
    },
  };
}

/**
 * Memory available to new work. Linux reports it directly; other hosts use
 * their free-memory reading, which counts only unclaimed pages.
 */
async function readAvailableMemory(): Promise<number> {
  if (process.platform === "linux") {
    const available = await readLinuxAvailableMemory();
    if (available !== undefined) return available;
  }
  return freemem();
}

async function readLinuxAvailableMemory(): Promise<number | undefined> {
  try {
    const content = await readFile("/proc/meminfo", "utf8");
    const match = /^MemAvailable:\s+(\d+)\s+kB$/mu.exec(content);
    if (match === null) return undefined;
    const kilobytes = Number(match[1]);
    return Number.isFinite(kilobytes) ? kilobytes * 1024 : undefined;
  } catch {
    return undefined;
  }
}
