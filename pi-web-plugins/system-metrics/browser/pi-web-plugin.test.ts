// @vitest-environment happy-dom
import type { PluginBackend, PluginPeer, StatusBarContextV5 } from "@jmfederico/pi-web/plugin-api";
import { html, render, svg } from "lit";
import { afterEach, expect, it, vi } from "vitest";
import { LocalizationService } from "../../../src/client/src/localization/service.js";
import { createPluginLocalization } from "../../../src/client/src/plugins/localization.js";
import plugin, { activateSystemMetricsPlugin } from "./pi-web-plugin.js";
import { SYSTEM_METRICS_CHIP_TAG } from "./systemMetricsChip.js";

const lifetimes: AbortController[] = [];

afterEach(() => {
  document.body.replaceChildren();
  for (const lifetime of lifetimes.splice(0)) lifetime.abort();
  localStorage.clear();
  vi.restoreAllMocks();
});

it("contributes one status bar item that renders the metrics chip", () => {
  const activation = plugin.activate(activationContext());
  const contributions = activation.contributions.statusBarItems;
  expect(contributions).toHaveLength(1);
  const contribution = contributions?.[0];
  if (contribution === undefined) throw new Error("Expected a status bar contribution");
  const peer = { request: vi.fn() } satisfies PluginPeer;
  const backend = { machineId: "local", forScope: () => peer } satisfies PluginBackend;
  const items = contribution.items(statusBarContext(backend));
  expect(items).toHaveLength(1);
  const item = items[0];
  if (item?.type !== "render") throw new Error("Expected a rendered status bar item");
  const template = item.render();
  const container = document.createElement("div");
  render(template, container);
  const chip = container.querySelector(SYSTEM_METRICS_CHIP_TAG);
  expect(chip).not.toBeNull();
  expect(chip?.tagName.toLowerCase()).toBe(SYSTEM_METRICS_CHIP_TAG);
});

it("rejects activation under another plugin id", () => {
  expect(() => activateSystemMetricsPlugin({ ...activationContext(), pluginId: "other" })).toThrow("must activate as plugin id system-metrics");
});

function activationContext() {
  const service = new LocalizationService({ development: false, preferences: { language: "en", formatLocale: "en" } });
  const lifetime = new AbortController();
  lifetimes.push(lifetime);
  return {
    apiVersion: 5 as const,
    pluginId: "system-metrics",
    runtimePluginId: "local.system-metrics",
    html,
    svg,
    localization: createPluginLocalization(service, "system-metrics", "local.system-metrics", lifetime.signal),
    signal: new AbortController().signal,
    lifetimeSignal: lifetime.signal,
  };
}

function statusBarContext(backend: PluginBackend): StatusBarContextV5 {
  return {
    machine: { id: "local", name: "Local", kind: "local" },
    catalog: {
      version: 1,
      machineId: "local",
      projects: { list: () => Promise.resolve([]), get: () => Promise.reject(new Error("not used")) },
      workspaces: { list: () => Promise.resolve([]), get: () => Promise.reject(new Error("not used")) },
      sessions: { list: () => Promise.resolve([]), get: () => Promise.reject(new Error("not used")) },
    },
    backend,
  };
}
