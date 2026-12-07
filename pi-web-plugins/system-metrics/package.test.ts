import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { PiWebPluginCatalog } from "../../src/server/piWebPluginCatalog.js";

const tempRoots: string[] = [];

afterEach(async () => {
  await Promise.all(tempRoots.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

describe("bundled system metrics package metadata", () => {
  it("is discovered as one bundled, machine-specific dual-entry plugin", async () => {
    const root = await mkdtemp(join(tmpdir(), "pi-web-system-metrics-package-"));
    tempRoots.push(root);
    const pluginsRoot = join(root, "plugins");
    const pluginRoot = join(pluginsRoot, "system-metrics");
    await mkdir(join(pluginRoot, "browser"), { recursive: true });
    await Promise.all([
      writeFile(join(pluginRoot, "package.json"), await readFile("pi-web-plugins/system-metrics/package.json", "utf8"), "utf8"),
      writeFile(join(pluginRoot, "browser", "pi-web-plugin.js"), "export default {};\n", "utf8"),
      writeFile(join(pluginRoot, "server-plugin.js"), "export default {};\n", "utf8"),
    ]);
    const catalog = new PiWebPluginCatalog({
      roots: [{ path: pluginsRoot, source: "bundled", scope: "bundled" }],
      packageProvider: false,
      configProvider: () => ({ plugins: {} }),
    });

    await expect(catalog.snapshot()).resolves.toMatchObject({
      plugins: [{
        id: "system-metrics",
        source: "bundled",
        scope: "bundled",
        machineSpecific: true,
        enabled: true,
        browserRoot: { path: "." },
        browserModule: { path: "browser/pi-web-plugin.js" },
        serverModule: { path: "server-plugin.js" },
      }],
      diagnostics: [],
    });
  });
});
