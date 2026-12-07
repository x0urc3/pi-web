import type { JsonObject, PluginPeer } from "@jmfederico/pi-web/plugin-api";
import { describe, expect, it, vi } from "vitest";
import { SystemMetricsClient } from "./systemMetricsClient.js";

function snapshotResponse(): JsonObject {
  return {
    cpuPercent: 42,
    cpuCores: 8,
    loadAverage: [1.5, 1.25, 1],
    memoryUsedBytes: 2_000,
    memoryTotalBytes: 8_000,
    memoryPercent: 25,
    sampledAt: 1_700_000_000_000,
  };
}

describe("system metrics client", () => {
  it("keeps the latest snapshot from the plugin's server entry", async () => {
    const request = vi.fn(() => Promise.resolve(snapshotResponse()));
    const client = new SystemMetricsClient();
    try {
      client.connect({ request } satisfies PluginPeer);
      await vi.waitFor(() => { expect(client.state.snapshot?.cpuPercent).toBe(42); });
      expect(request).toHaveBeenCalledWith("system.metrics", null);
      expect(client.state.failure).toBeUndefined();
    } finally {
      client.dispose();
    }
  });

  it("keeps the last snapshot when a refresh fails", async () => {
    vi.useFakeTimers();
    const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const readings = { failing: false };
    const request = vi.fn(() => readings.failing
      ? Promise.reject(new Error("machine unreachable"))
      : Promise.resolve(snapshotResponse()));
    const client = new SystemMetricsClient();
    try {
      client.connect({ request } satisfies PluginPeer);
      await vi.advanceTimersByTimeAsync(0);
      expect(client.state.snapshot?.cpuPercent).toBe(42);
      readings.failing = true;
      await vi.advanceTimersByTimeAsync(2_000);
      expect(client.state.failure).toBe("machine unreachable");
      expect(client.state.snapshot?.cpuPercent).toBe(42);
      expect(warning).toHaveBeenCalledOnce();
    } finally {
      client.dispose();
      warning.mockRestore();
      vi.useRealTimers();
    }
  });

  it("reports no snapshot without a server connection", () => {
    const client = new SystemMetricsClient();
    try {
      client.connect(undefined);
      expect(client.state.snapshot).toBeUndefined();
      expect(client.state.failure).toBeUndefined();
    } finally {
      client.dispose();
    }
  });
});
