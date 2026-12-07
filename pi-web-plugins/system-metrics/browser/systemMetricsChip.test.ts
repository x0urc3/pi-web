// @vitest-environment happy-dom
import type { JsonObject, PluginPeer } from "@jmfederico/pi-web/plugin-api";
import { afterEach, expect, it } from "vitest";
import { LocalizationService } from "../../../src/client/src/localization/service.js";
import { createPluginLocalization } from "../../../src/client/src/plugins/localization.js";
import { SystemMetricsClient } from "./systemMetricsClient.js";
import { defineSystemMetricsChip, SystemMetricsChip, SYSTEM_METRICS_CHIP_TAG } from "./systemMetricsChip.js";
import { createSystemMetricsContent } from "./systemMetricsLocalization.js";

const lifetimes: AbortController[] = [];

afterEach(() => {
  document.body.replaceChildren();
  for (const lifetime of lifetimes.splice(0)) lifetime.abort();
  localStorage.clear();
});

it("shows host CPU and memory utilization with a detail tooltip", async () => {
  defineSystemMetricsChip();
  const chip = document.createElement(SYSTEM_METRICS_CHIP_TAG);
  const client = new SystemMetricsClient();
  const response: JsonObject = {
    cpuPercent: 42,
    cpuCores: 8,
    loadAverage: [1.5, 1.25, 1],
    memoryUsedBytes: 2_000_000_000,
    memoryTotalBytes: 8_000_000_000,
    memoryPercent: 25,
    sampledAt: 1_700_000_000_000,
  };
  const peer = { request: () => Promise.resolve(response) } satisfies PluginPeer;
  Object.assign(chip, {
    content: createSystemMetricsContent(localizationFixture()),
    client,
    peer,
    machineName: "Local",
  });
  document.body.append(chip);
  try {
    if (!(chip instanceof SystemMetricsChip)) throw new Error("Expected the system metrics chip");
    await waitFor(() => (chip.shadowRoot?.textContent ?? "").includes("CPU 42%"));
    expect(chip.shadowRoot?.textContent).toContain("MEM 25%");
    expect(chip.getAttribute("title")).toContain("Local");
    expect(chip.getAttribute("title")).toContain("8 cores");
    expect(chip.getAttribute("title")).toContain("1.5 / 1.25 / 1");
  } finally {
    client.dispose();
  }
});

it("shows a placeholder until the host reports a sample", async () => {
  defineSystemMetricsChip();
  const chip = document.createElement(SYSTEM_METRICS_CHIP_TAG);
  const client = new SystemMetricsClient();
  Object.assign(chip, {
    content: createSystemMetricsContent(localizationFixture()),
    client,
    peer: undefined,
    machineName: "Local",
  });
  document.body.append(chip);
  try {
    if (!(chip instanceof SystemMetricsChip)) throw new Error("Expected the system metrics chip");
    await waitFor(() => (chip.shadowRoot?.textContent ?? "").includes("CPU —"));
    expect(chip.shadowRoot?.textContent).toContain("MEM —");
    expect(chip.getAttribute("title")).toBe("Host metrics are not available yet.");
  } finally {
    client.dispose();
  }
});

function localizationFixture() {
  const service = new LocalizationService({ development: false, preferences: { language: "en", formatLocale: "en" } });
  const lifetime = new AbortController();
  lifetimes.push(lifetime);
  return createPluginLocalization(service, "system-metrics", "local.system-metrics", lifetime.signal);
}

async function waitFor(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error("Timed out waiting for the chip to update");
}
