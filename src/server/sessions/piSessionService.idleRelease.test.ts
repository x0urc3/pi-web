import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SessionManager } from "../../piSdk.js";
import { createPiSessionManagerGateway, sessionDirInDefaultPiStore } from "./piSessionManagerGateway.js";
import { PiSessionService } from "./piSessionService.js";
import { CapturingSessionEventHub, fakeRuntime, testModelRuntime } from "./piSessionService.testSupport.js";
import { SessionArchiveStore } from "./sessionArchiveStore.js";
import { SessionMediaIndex } from "./sessionMediaIndex.js";
import { SessionNotificationStore } from "./sessionNotificationStore.js";
import { PendingExtensionDialogStore } from "./pendingExtensionDialogStore.js";
import { EventEmitter } from "node:events";
import type { RealtimeSocket } from "../realtime/sessionEventHub.js";

/** The window a hosted runtime may sit unused before the daemon releases it. */
const RELEASE_WINDOW_MS = 60_000;
/** How far the clock moves between two sweeps. */
const SWEEP_STEP_MS = 120_000;

class FakeSocket extends EventEmitter implements RealtimeSocket {
  readonly OPEN = 1;
  readyState = this.OPEN;
  send = vi.fn();
  terminate = vi.fn();
}

interface Fixture {
  service: PiSessionService;
  hub: CapturingSessionEventHub;
  notifications: SessionNotificationStore;
  dialogs: PendingExtensionDialogStore;
  cwd: string;
  /** Move the injected clock and let the sweep run. */
  advance: (ms: number) => Promise<void>;
  startSession: (patch?: { isStreaming?: boolean; sessionFile?: string | null }) => Promise<{ id: string; cwd: string }>;
  cleanup: () => Promise<void>;
}

describe("PiSessionService idle session release", () => {
  let fixture: Fixture;

  beforeEach(async () => {
    vi.useFakeTimers();
    fixture = await createFixture();
  });

  afterEach(async () => {
    await fixture.cleanup();
    vi.useRealTimers();
  });

  it("releases a hosted runtime nobody used for the whole window", async () => {
    const session = await fixture.startSession();

    await fixture.advance(SWEEP_STEP_MS);

    expect(fixture.service.activeCount()).toBe(0);
    expect(session.id).not.toBe("");
  });

  it("keeps a runtime that is still working", async () => {
    await fixture.startSession({ isStreaming: true });

    await fixture.advance(SWEEP_STEP_MS);

    expect(fixture.service.activeCount()).toBe(1);
  });

  it("keeps a runtime a browser is subscribed to", async () => {
    const session = await fixture.startSession();
    fixture.hub.add(session.id, new FakeSocket());

    await fixture.advance(SWEEP_STEP_MS);

    expect(fixture.service.activeCount()).toBe(1);
  });

  it("keeps a runtime with a parked extension dialog", async () => {
    const session = await fixture.startSession();
    fixture.dialogs.open({ sessionId: session.id, kind: "confirm", title: "Proceed?", runScoped: false });

    await fixture.advance(SWEEP_STEP_MS);

    expect(fixture.service.activeCount()).toBe(1);
  });

  it("keeps a runtime whose session was never persisted", async () => {
    await fixture.startSession({ sessionFile: null });

    await fixture.advance(SWEEP_STEP_MS);

    expect(fixture.service.activeCount()).toBe(1);
  });

  it("reopens a released session on demand", async () => {
    const session = await fixture.startSession();
    await fixture.advance(SWEEP_STEP_MS);
    expect(fixture.service.activeCount()).toBe(0);

    await fixture.service.status({ id: session.id, cwd: session.cwd });

    expect(fixture.service.activeCount()).toBe(1);
  });

  it("keeps the session's notifications across the release", async () => {
    const session = await fixture.startSession();
    const generation = fixture.notifications.currentGeneration(session.id, session.cwd);
    if (generation === undefined) throw new Error("Expected the session to own a notification generation");
    fixture.notifications.addNotification(generation, "release notice", "info");

    await fixture.advance(SWEEP_STEP_MS);
    expect(fixture.service.activeCount()).toBe(0);
    await fixture.service.status({ id: session.id, cwd: session.cwd });

    const inbox = fixture.notifications.inboxSnapshot(session.id, session.cwd);
    expect(inbox.notifications.map((notification) => notification.message)).toContain("release notice");
  });

  it("keeps media bindings a browser may still fetch", async () => {
    const session = await fixture.startSession();
    const scope = { id: session.id, cwd: session.cwd };
    const reference = fixture.hub.mediaIndex.reference(scope, {
      type: "image",
      data: Buffer.from("not-a-real-image").toString("base64"),
      mimeType: "image/png",
    });
    if (reference === undefined) throw new Error("Expected the image to be indexed");

    await fixture.advance(SWEEP_STEP_MS);

    expect(fixture.hub.mediaIndex.get(scope, reference.mediaId)).toBeDefined();
  });
});

async function createFixture(): Promise<Fixture> {
  const root = await mkdtemp(join(tmpdir(), "pi-web-idle-release-"));
  const cwd = join(root, "workspace");
  const agentDir = join(root, "agent");
  await mkdir(cwd, { recursive: true });
  await mkdir(agentDir, { recursive: true });

  const gateway = createPiSessionManagerGateway({ agentDir, env: { HOME: root } });
  const hub = new CapturingSessionEventHub(new SessionMediaIndex({
    readDimensions: () => ({ width: 1, height: 1 }),
  }));
  const notifications = new SessionNotificationStore();
  const dialogs = new PendingExtensionDialogStore();
  let clock = new Date("2026-02-01T10:00:00.000Z");
  const runtimePatches = new Map<string, { isStreaming?: boolean; sessionFile?: string | null }>();

  const service = new PiSessionService(hub, {
    agentDir,
    modelRuntime: testModelRuntime,
    sessionManager: gateway,
    archiveStore: new SessionArchiveStore(join(root, "archive.json")),
    notificationStore: notifications,
    pendingExtensionDialogStore: dialogs,
    createAgentRuntime: (_factory, options) => {
      const manager = options.sessionManager;
      if (!(manager instanceof SessionManager)) throw new Error("Expected real SDK session storage");
      const id = manager.getSessionId();
      const patch = runtimePatches.get(id);
      const sessionFile = patch?.sessionFile === undefined ? manager.getSessionFile() : patch.sessionFile ?? undefined;
      return Promise.resolve(fakeRuntime(id, {
        sessionManager: manager,
        sessionFile,
        ...(patch?.isStreaming === undefined ? {} : { isStreaming: patch.isStreaming }),
      }).runtime);
    },
    heartbeatIntervalMs: 600_000,
    idleSessionReleaseMs: RELEASE_WINDOW_MS,
    now: () => clock,
  });

  const startSession = async (patch: { isStreaming?: boolean; sessionFile?: string | null } = {}) => {
    const manager = SessionManager.create(cwd, sessionDirInDefaultPiStore(join(agentDir, "sessions"), cwd));
    manager.appendMessage({ role: "user", content: "hello", timestamp: 0 });
    const id = manager.getSessionId();
    runtimePatches.set(id, patch);
    try {
      await service.status({ id, cwd });
    } finally {
      runtimePatches.delete(id);
    }
    return { id, cwd };
  };

  const advance = async (ms: number) => {
    clock = new Date(clock.getTime() + ms);
    await vi.advanceTimersByTimeAsync(SWEEP_STEP_MS);
  };

  return {
    service,
    hub,
    notifications,
    dialogs,
    cwd,
    advance,
    startSession,
    cleanup: async () => {
      await service.dispose();
      await rm(root, { recursive: true, force: true });
    },
  };
}
