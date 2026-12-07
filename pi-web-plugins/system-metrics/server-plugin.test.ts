import type {
  JsonValue,
  ServerPluginActivationContextV5 as ServerPluginActivationContext,
  ServerPluginPeerRequestContextV5 as ServerPluginPeerRequestContext,
  ServerPluginPeerV5 as ServerPluginPeer,
} from "@jmfederico/pi-web/server-plugin-api";
import { describe, expect, it } from "vitest";
import { activateSystemMetricsPlugin } from "./server-plugin.js";
import { SYSTEM_METRICS_OPERATION, type SystemMetricsSnapshot } from "./systemMetricsContract.js";

const snapshot: SystemMetricsSnapshot = {
  cpuPercent: 42,
  cpuCores: 8,
  loadAverage: [1.5, 1.25, 1],
  memoryUsedBytes: 2_000,
  memoryTotalBytes: 8_000,
  memoryPercent: 25,
  sampledAt: 1_700_000_000_000,
};

describe("system metrics server entry", () => {
  it("serves the latest host sample for the machine scope", async () => {
    const activation = activateSystemMetricsPlugin(activationContext(), source({ snapshot }));
    expect(await requireRequest(activation.peer)(request(SYSTEM_METRICS_OPERATION))).toEqual({
      cpuPercent: 42,
      cpuCores: 8,
      loadAverage: [1.5, 1.25, 1],
      memoryUsedBytes: 2_000,
      memoryTotalBytes: 8_000,
      memoryPercent: 25,
      sampledAt: 1_700_000_000_000,
    });
  });

  it("rejects unsupported operations, other scopes, and requests before the first sample", () => {
    const requestPeer = requireRequest(activateSystemMetricsPlugin(activationContext(), source({ snapshot })).peer);
    expect(() => requestPeer(request("metrics.read"))).toThrow("Unsupported system metrics operation");
    expect(() => requestPeer({
      ...request(SYSTEM_METRICS_OPERATION),
      scope: { kind: "project", project: { id: "project", name: "Project", path: "/project" } },
    })).toThrow("System metrics are only available for the machine scope");

    const emptyPeer = requireRequest(activateSystemMetricsPlugin(activationContext(), source({ snapshot: undefined })).peer);
    expect(() => emptyPeer(request(SYSTEM_METRICS_OPERATION))).toThrow("System metrics are not sampled yet");
  });

  it("starts and stops sampling with the plugin lifetime", async () => {
    const lifecycle = source({ snapshot });
    const activation = activateSystemMetricsPlugin(activationContext(), lifecycle);
    await activation.start?.({ capabilities: { resolve: () => { throw new Error("System metrics declares no capabilities"); } }, signal: new AbortController().signal });
    expect(lifecycle.started).toBe(true);
    await activation.dispose?.(new AbortController().signal);
    expect(lifecycle.stopped).toBe(true);
  });
});

function requireRequest(peer: ServerPluginPeer | undefined): (context: ServerPluginPeerRequestContext) => JsonValue | Promise<JsonValue> {
  const request = peer?.request?.bind(peer);
  if (request === undefined) throw new Error("Expected a peer with request support");
  return request;
}

function source(options: { snapshot: SystemMetricsSnapshot | undefined }) {
  return {
    started: false,
    stopped: false,
    start() { this.started = true; },
    stop() { this.stopped = true; },
    snapshot: () => options.snapshot,
  };
}

function request(operation: string): ServerPluginPeerRequestContext {
  return { scope: { kind: "machine" }, operation, input: null, signal: new AbortController().signal };
}

function activationContext(): ServerPluginActivationContext {
  return {
    apiVersion: 5,
    pluginId: "system-metrics",
    packageRoot: "/plugin",
    dataDirectory: "/data",
    logger: { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined },
    settings: {},
    execFile: () => Promise.reject(new Error("not used")),
    signal: new AbortController().signal,
    lifetimeSignal: new AbortController().signal,
  };
}
