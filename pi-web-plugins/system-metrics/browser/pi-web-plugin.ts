import type {
  PiWebPlugin,
  PluginActivationContextV5,
  PluginActivationResultV5,
  PluginPeer,
  StatusBarContextV5,
} from "@jmfederico/pi-web/plugin-api";
import { SystemMetricsClient } from "./systemMetricsClient.js";
import { defineSystemMetricsChip, renderSystemMetricsChip } from "./systemMetricsChip.js";
import { createSystemMetricsContent } from "./systemMetricsLocalization.js";

const plugin = {
  apiVersion: 5,
  name: "System metrics",
  activate: (context) => activateSystemMetricsPlugin(context),
} satisfies PiWebPlugin;

export default plugin;

export function activateSystemMetricsPlugin(context: PluginActivationContextV5): PluginActivationResultV5 {
  if (context.pluginId !== "system-metrics") {
    throw new Error(`System metrics browser entry must activate as plugin id system-metrics, received ${context.pluginId}`);
  }
  if (context.localization === undefined) throw new Error("The system metrics plugin requires a localization-capable PI WEB host");
  const content = createSystemMetricsContent(context.localization);
  const client = new SystemMetricsClient();
  defineSystemMetricsChip();
  // One peer per machine keeps the client's connection stable while the host
  // re-renders the status bar on every session status update.
  const peers = new Map<string, PluginPeer>();
  const peerFor = (statusBarContext: StatusBarContextV5): PluginPeer | undefined => {
    const backend = statusBarContext.backend;
    if (backend === undefined) return undefined;
    const existing = peers.get(backend.machineId);
    if (existing !== undefined) return existing;
    const peer = backend.forScope({ kind: "machine" });
    peers.set(backend.machineId, peer);
    return peer;
  };
  return {
    dispose: () => {
      client.dispose();
      peers.clear();
    },
    contributions: {
      statusBarItems: [{
        id: "system-metrics",
        items: (statusBarContext: StatusBarContextV5) => [{
          type: "render",
          render: () => renderSystemMetricsChip(context.html, content, client, peerFor(statusBarContext), statusBarContext.machine.name),
        }],
      }],
    },
  };
}
