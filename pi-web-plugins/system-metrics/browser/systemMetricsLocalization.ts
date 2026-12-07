import type { PluginLocalization } from "@jmfederico/pi-web/plugin-api";
import definitions from "./systemMetrics.messages.js";

export function createSystemMetricsContent(localization: PluginLocalization) {
  const messages = localization.registerMessages("system-metrics", definitions);
  return { localization, messages };
}

export type SystemMetricsContent = ReturnType<typeof createSystemMetricsContent>;
