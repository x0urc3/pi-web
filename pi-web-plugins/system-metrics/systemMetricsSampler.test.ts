import { afterEach, describe, expect, it, vi } from "vitest";
import { cpuUtilization, SystemMetricsSampler, type CpuTimesSample, type SystemMetricsReader } from "./systemMetricsSampler.js";

afterEach(() => {
  vi.useRealTimers();
});

describe("host utilization sampling", () => {
  it("measures the share of all cores in use between two readings", () => {
    expect(cpuUtilization([{ idle: 100, total: 200 }], [{ idle: 150, total: 300 }])).toBe(50);
    expect(cpuUtilization([{ idle: 0, total: 0 }], [{ idle: 0, total: 0 }])).toBeNull();
    expect(cpuUtilization([], [])).toBeNull();
  });

  it("reports no CPU percentage before the second reading and memory use afterwards", async () => {
    vi.useFakeTimers();
    let cpuTimes: CpuTimesSample[] = [{ idle: 100, total: 200 }];
    const reader: SystemMetricsReader = {
      readCpuTimes: () => cpuTimes,
      readMemory: () => Promise.resolve({ usedBytes: 1_000, totalBytes: 4_000 }),
      readLoadAverage: () => [1.5, 1.25, 1],
    };
    const sampler = new SystemMetricsSampler(reader, { intervalMs: 1_000, now: () => 1_700_000_000_000 });
    sampler.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(sampler.snapshot()).toEqual({
      cpuPercent: null,
      cpuCores: 1,
      loadAverage: [1.5, 1.25, 1],
      memoryUsedBytes: 1_000,
      memoryTotalBytes: 4_000,
      memoryPercent: 25,
      sampledAt: 1_700_000_000_000,
    });

    cpuTimes = [{ idle: 150, total: 300 }];
    await vi.advanceTimersByTimeAsync(1_000);
    expect(sampler.snapshot()?.cpuPercent).toBe(50);
    sampler.stop();
  });

  it("keeps the previous sample when a reading fails", async () => {
    vi.useFakeTimers();
    const failure = new Error("memory reading failed");
    const readings = { failing: false };
    const onError = vi.fn();
    const reader: SystemMetricsReader = {
      readCpuTimes: () => [{ idle: 0, total: 100 }],
      readMemory: () => readings.failing
        ? Promise.reject(failure)
        : Promise.resolve({ usedBytes: 500, totalBytes: 1_000 }),
      readLoadAverage: () => null,
    };
    const sampler = new SystemMetricsSampler(reader, { intervalMs: 1_000, onError });
    sampler.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(sampler.snapshot()?.memoryUsedBytes).toBe(500);

    readings.failing = true;
    await vi.advanceTimersByTimeAsync(1_000);
    expect(sampler.snapshot()?.memoryUsedBytes).toBe(500);
    expect(onError).toHaveBeenCalledExactlyOnceWith(failure);
    sampler.stop();
  });
});
