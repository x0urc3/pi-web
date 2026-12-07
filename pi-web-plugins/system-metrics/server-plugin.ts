import type {
  JsonObject,
  JsonValue,
  PiWebServerPlugin,
  ServerPluginActivationContextV5,
  ServerPluginActivationV5,
  ServerPluginPeerRequestContextV5,
  ServerPluginPeerV5,
} from "@jmfederico/pi-web/server-plugin-api";
import { SYSTEM_METRICS_OPERATION } from "./systemMetricsContract.js";
import { createNodeSystemMetricsReader } from "./nodeSystemMetricsReader.js";
import { SystemMetricsSampler, type SystemMetricsSource } from "./systemMetricsSampler.js";
const plugin: PiWebServerPlugin = {
  apiVersion: 5,
  name: "System metrics",
  activate(context) {
    return activateSystemMetricsPlugin(context);
  },
};

export default plugin;

export function activateSystemMetricsPlugin(
  context: ServerPluginActivationContextV5,
  source: SystemMetricsSource = new SystemMetricsSampler(createNodeSystemMetricsReader()),
): ServerPluginActivationV5 {
  if (context.pluginId !== "system-metrics") {
    throw new Error(`System metrics server entry must activate as plugin id system-metrics, received ${context.pluginId}`);
  }
  const sampler = source;
  let disposed = false;
  const release = (): void => {
    if (disposed) return;
    disposed = true;
    sampler.stop();
  };
  context.lifetimeSignal.addEventListener("abort", release, { once: true });
  const peer: ServerPluginPeerV5 = {
    request: (request) => requestSystemMetrics(sampler, request),
  };
  return {
    peer,
    start: () => { sampler.start(); },
    dispose: () => {
      context.lifetimeSignal.removeEventListener("abort", release);
      release();
    },
  };
}

function requestSystemMetrics(sampler: SystemMetricsSource, request: ServerPluginPeerRequestContextV5): JsonValue {
  if (request.operation !== SYSTEM_METRICS_OPERATION) {
    throw new Error(`Unsupported system metrics operation: ${request.operation}`);
  }
  if (request.scope.kind !== "machine") {
    throw new Error(`System metrics are only available for the machine scope, received ${request.scope.kind}`);
  }
  const snapshot = sampler.snapshot();
  if (snapshot === undefined) throw new Error("System metrics are not sampled yet");
  const loadAverage = snapshot.loadAverage;
  const response: JsonObject = {
    cpuPercent: snapshot.cpuPercent,
    cpuCores: snapshot.cpuCores,
    loadAverage: loadAverage === null ? null : [loadAverage[0], loadAverage[1], loadAverage[2]],
    memoryUsedBytes: snapshot.memoryUsedBytes,
    memoryTotalBytes: snapshot.memoryTotalBytes,
    memoryPercent: snapshot.memoryPercent,
    sampledAt: snapshot.sampledAt,
  };
  return response;
}
