import type { HtmlTemplateTag, PluginPeer } from "@jmfederico/pi-web/plugin-api";
import type { SystemMetricsClient } from "./systemMetricsClient.js";
import type { SystemMetricsContent } from "./systemMetricsLocalization.js";
import type { SystemMetricsSnapshot } from "../systemMetricsContract.js";

export const SYSTEM_METRICS_CHIP_TAG = "pi-web-system-metrics-chip";

/**
 * Builds the chip template. The element name is written literally because
 * template tags require static element names; tests keep it in step with
 * {@link SYSTEM_METRICS_CHIP_TAG}.
 */
export function renderSystemMetricsChip(
  html: HtmlTemplateTag,
  content: SystemMetricsContent,
  client: SystemMetricsClient,
  peer: PluginPeer | undefined,
  machineName: string,
): ReturnType<HtmlTemplateTag> {
  return html`<pi-web-system-metrics-chip .content=${content} .client=${client} .peer=${peer} .machineName=${machineName}></pi-web-system-metrics-chip>`;
}

/** Registers the chip once; later activations reuse the registered element. */
export function defineSystemMetricsChip(): void {
  if (typeof customElements === "undefined") throw new Error("System metrics requires browser Custom Elements support");
  if (customElements.get(SYSTEM_METRICS_CHIP_TAG) !== undefined) return;
  customElements.define(SYSTEM_METRICS_CHIP_TAG, SystemMetricsChip);
}

/** Renders host CPU and memory utilization for the core status bar. */
export class SystemMetricsChip extends HTMLElement {
  private contentValue: SystemMetricsContent | undefined;
  private clientValue: SystemMetricsClient | undefined;
  private peerValue: PluginPeer | undefined;
  private machineNameValue = "";
  private unsubscribe: (() => void) | undefined;
  private readonly root: ShadowRoot;
  private readonly styleElement: HTMLStyleElement;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.styleElement = document.createElement("style");
    this.styleElement.textContent = ":host { display: inline-flex; align-items: center; gap: 12px; } span { color: inherit; font: inherit; white-space: nowrap; }";
    this.root.append(this.styleElement);
  }

  set content(value: SystemMetricsContent | undefined) {
    if (value === this.contentValue) return;
    this.contentValue = value;
    this.render();
  }

  set client(value: SystemMetricsClient | undefined) {
    if (value === this.clientValue) return;
    this.clientValue = value;
    this.render();
  }

  set peer(value: PluginPeer | undefined) {
    if (value === this.peerValue) return;
    this.peerValue = value;
    if (this.isConnected) this.clientValue?.connect(value);
  }

  set machineName(value: string) {
    if (value === this.machineNameValue) return;
    this.machineNameValue = value;
    this.render();
  }

  connectedCallback(): void {
    this.unsubscribe = this.clientValue?.subscribe(() => { this.render(); });
    this.clientValue?.connect(this.peerValue);
    this.render();
  }

  disconnectedCallback(): void {
    this.unsubscribe?.();
    this.unsubscribe = undefined;
  }

  private render(): void {
    const content = this.contentValue;
    if (content === undefined) return;
    const snapshot = this.clientValue?.state.snapshot;
    const cpu = document.createElement("span");
    cpu.textContent = content.messages.t("cpu", { percent: percent(content, snapshot?.cpuPercent) });
    const memory = document.createElement("span");
    memory.textContent = content.messages.t("memory", { percent: percent(content, snapshot?.memoryPercent) });
    this.root.replaceChildren(this.styleElement, cpu, memory);
    this.title = detail(content, snapshot, this.machineNameValue);
  }
}

function percent(content: SystemMetricsContent, value: number | null | undefined): string {
  if (value === null || value === undefined) return content.messages.t("unavailable");
  return content.localization.number(value / 100, { style: "percent", maximumFractionDigits: 0 });
}

function detail(content: SystemMetricsContent, snapshot: SystemMetricsSnapshot | undefined, machineName: string): string {
  if (snapshot === undefined) return content.messages.t("detailUnavailable");
  const loadAverage = snapshot.loadAverage;
  const load = loadAverage === null
    ? content.messages.t("unavailable")
    : loadAverage.map((value) => content.localization.number(value, { maximumFractionDigits: 2 })).join(" / ");
  return content.messages.t("detail", {
    machine: machineName,
    percent: percent(content, snapshot.cpuPercent),
    cores: snapshot.cpuCores,
    load,
    used: formatBytes(snapshot.memoryUsedBytes),
    total: formatBytes(snapshot.memoryTotalBytes),
  });
}

function formatBytes(value: number): string {
  const units = ["B", "KiB", "MiB", "GiB", "TiB"];
  let size = value;
  let unit = 0;
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024;
    unit += 1;
  }
  return `${size.toFixed(unit === 0 ? 0 : 1)} ${units[unit] ?? "B"}`;
}
