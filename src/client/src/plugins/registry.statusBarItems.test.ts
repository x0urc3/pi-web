import { html } from "lit";
import { expect, it, vi } from "vitest";
import { PluginRegistry } from "./registry";
import type { PiWebPlugin, StatusBarContext, StatusBarContribution, StatusBarItem } from "./types";

it("collects status bar items by order, default order, and qualified contribution id", async () => {
  const registry = new PluginRegistry();
  const context = statusBarContext("local");
  const firstItems: StatusBarItem[] = [
    { type: "text", text: "CPU 12%", title: "Host processor" },
    { type: "render", render: () => html`<span>Memory</span>` },
  ];
  const visible = vi.fn<NonNullable<StatusBarContribution["visible"]>>(() => true);
  const items = vi.fn<StatusBarContribution["items"]>(() => firstItems);
  const hiddenItems = vi.fn<StatusBarContribution["items"]>(() => [{ type: "text", text: "hidden" }]);
  const contributions: StatusBarContribution[] = [
    { id: "late", order: 1100, items: () => [{ type: "text", text: "late" }] },
    { id: "default", items: () => [{ type: "text", text: "default" }] },
    { id: "a", order: 20, items: () => [{ type: "text", text: "zeta:a" }] },
    { id: "hidden", order: 0, visible: () => false, items: hiddenItems },
    { id: "first", order: 10, visible, items },
  ];
  try {
    await registry.register({ id: "zeta", plugin: statusBarPlugin(contributions) });
    await registry.register({ id: "alpha", plugin: statusBarPlugin([
      { id: "z", order: 20, items: () => [{ type: "text", text: "alpha:z" }] },
    ]) });

    const collected = registry.getStatusBarItems(context);
    expect(collected).toHaveLength(6);
    expect(collected.slice(0, 1)).toEqual(firstItems.slice(0, 1));
    expect(collected.slice(2)).toEqual([
      { type: "text", text: "alpha:z" },
      { type: "text", text: "zeta:a" },
      { type: "text", text: "default" },
      { type: "text", text: "late" },
    ]);
    const rendered = collected[1];
    const original = firstItems[1];
    if (rendered?.type !== "render" || original?.type !== "render") throw new Error("Expected custom item");
    expect(rendered.render()).toEqual(original.render());
    expect(visible).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ machine: context.machine }));
    expect(items).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ machine: context.machine }));
    expect(items.mock.calls[0]?.[0].machine.id).toBe("local");
    expect(hiddenItems).not.toHaveBeenCalled();
  } finally {
    await registry.dispose();
  }
});

it("gates machine-specific items against the selected machine", async () => {
  const registry = new PluginRegistry();
  const items = vi.fn<StatusBarContribution["items"]>((context) => [{ type: "text", text: context.machine.id }]);
  const activate = vi.fn<PiWebPlugin["activate"]>(() => ({ contributions: { statusBarItems: [{ id: "metrics", items }] } }));
  const plugin: PiWebPlugin = { apiVersion: 5, name: "Metrics", activate };
  try {
    await registry.register({ id: "metrics", plugin, machineId: "remote" });
    expect(registry.getStatusBarItems(statusBarContext("local"))).toEqual([]);
    expect(items).not.toHaveBeenCalled();
    expect(registry.getStatusBarItems(statusBarContext("remote"))).toEqual([{ type: "text", text: "remote" }]);
  } finally {
    await registry.dispose();
  }
});

it("omits a failing render item without dropping the remaining items", async () => {
  const registry = new PluginRegistry();
  const error = new Error("broken render");
  const template = html`<span>Healthy item</span>`;
  const render = vi.fn(() => template);
  const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  try {
    await registry.register({ id: "metrics", plugin: statusBarPlugin([
      { id: "mixed", items: () => [
        { type: "text", text: "Before" },
        { type: "render", render: () => { throw error; } },
        { type: "render", render },
        { type: "text", text: "After" },
      ] },
    ]) });
    warning.mockClear();
    const collected = registry.getStatusBarItems(statusBarContext("local"));
    expect(collected).toHaveLength(3);
    expect([collected[0], collected[2]]).toEqual([
      { type: "text", text: "Before" },
      { type: "text", text: "After" },
    ]);
    expect(warning).toHaveBeenCalledExactlyOnceWith(
      "PI WEB plugin status bar item metrics:mixed render failed for machine local", error,
    );
    const item = collected[1];
    if (item?.type !== "render") throw new Error("Expected healthy custom item");
    expect(item.render()).toBe(template);
  } finally {
    await registry.dispose();
    warning.mockRestore();
  }
});

it("rejects status bar contributions from browser API v4 plugins", async () => {
  const registry = new PluginRegistry();
  const plugin: PiWebPlugin = {
    apiVersion: 4,
    name: "Legacy metrics",
    activate: () => ({ contributions: { statusBarItems: [{ id: "metrics", items: () => [] }] } }),
  };
  try {
    await expect(registry.register({ id: "legacy", plugin })).rejects.toThrow("Status bar contributions require browser API v5");
  } finally {
    await registry.dispose();
  }
});

function statusBarPlugin(statusBarItems: StatusBarContribution[]): PiWebPlugin {
  return { apiVersion: 5, name: "System metrics", activate: () => ({ contributions: { statusBarItems } }) };
}

function statusBarContext(machineId: string): StatusBarContext {
  return {
    machine: { id: machineId, name: machineId, kind: machineId === "local" ? "local" : "remote" },
  };
}
