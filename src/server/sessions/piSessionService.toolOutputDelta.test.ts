import { describe, expect, it } from "vitest";
import { PiSessionService } from "./piSessionService.js";
import { CapturingSessionEventHub, fakeRuntime, runtimeCreator, sessionGateway, sessionRecord, sessionRef, testModelRuntime } from "./piSessionService.testSupport.js";

const TEST_AGENT_DIR = "/tmp/pi-web-test-agent";

/** The SDK's shape for a streamed tool update: the full accumulated output. */
function toolUpdate(text: string) {
  return { content: [{ type: "text", text }], details: { truncated: false } };
}

describe("PiSessionService delta-encoded tool output", () => {
  function toolService() {
    const fake = fakeRuntime("session-1");
    const events = new CapturingSessionEventHub();
    const service = new PiSessionService(events, {
      agentDir: TEST_AGENT_DIR,
      modelRuntime: testModelRuntime,
      createAgentRuntime: runtimeCreator(fake.runtime),
      sessionManager: sessionGateway([sessionRecord("session-1")]),
      heartbeatIntervalMs: 60_000,
    });
    return { fake, service, events };
  }

  const toolEvents = (events: CapturingSessionEventHub) =>
    events.sessionEvents.flatMap(({ event }) => event.type === "tool.update" || event.type === "tool.append" ? [event] : []);

  it("publishes the whole output first and the difference afterwards", async () => {
    const { fake, service, events } = toolService();
    try {
      await service.start("/workspace");
      fake.emit({ type: "tool_execution_update", toolCallId: "call-1", toolName: "bash", partialResult: toolUpdate("hello") });
      fake.emit({ type: "tool_execution_update", toolCallId: "call-1", toolName: "bash", partialResult: toolUpdate("hello world") });
      expect(toolEvents(events)).toMatchObject([
        { type: "tool.update", text: "hello" },
        { type: "tool.append", text: " world" },
      ]);
    } finally {
      await service.dispose();
    }
  });

  it("keeps a nested tool's output inside its parent result", async () => {
    const { fake, service, events } = toolService();
    try {
      await service.start("/workspace");
      fake.emit({
        type: "tool_execution_update",
        toolCallId: "child-1",
        toolName: "bash",
        parentToolCallId: "parent-1",
        partialResult: toolUpdate("nested output"),
      });
      // A nested tool's output belongs to its parent's result, so it is not
      // published as a tool update of its own.
      const toolUpdates = events.sessionEvents.flatMap(({ event }) => event.type === "tool.update" ? [event] : []);
      expect(toolUpdates).toEqual([]);
      expect(events.sessionEvents.some(({ event }) => event.type === "pi.event")).toBe(true);
    } finally {
      await service.dispose();
    }
  });

  it("releases a session's tracked output when the session is closed", async () => {
    const { fake, service, events } = toolService();
    try {
      await service.start("/workspace");
      fake.emit({ type: "tool_execution_update", toolCallId: "call-1", toolName: "bash", partialResult: toolUpdate("output") });
      // The provider reports the session's tracked output while it is live.
      const provider = events.sessionJoinFrameProvider("session-1");
      expect(provider?.().length).toBeGreaterThan(0);
      // Closing the session never reports the tool call completing, so the
      // tracked output would otherwise be retained for the daemon's lifetime.
      await service.stop(sessionRef("session-1"));
      expect(provider?.()).toEqual([]);
    } finally {
      await service.dispose();
    }
  });

  it("publishes the whole output again when the tool rewrites it", async () => {
    const { fake, service, events } = toolService();
    try {
      await service.start("/workspace");
      fake.emit({ type: "tool_execution_update", toolCallId: "call-1", toolName: "bash", partialResult: toolUpdate("hello") });
      fake.emit({ type: "tool_execution_update", toolCallId: "call-1", toolName: "bash", partialResult: toolUpdate("goodbye") });
      expect(toolEvents(events)).toMatchObject([
        { type: "tool.update", text: "hello" },
        { type: "tool.update", text: "goodbye" },
      ]);
    } finally {
      await service.dispose();
    }
  });

  it("hands a subscriber that joins mid-tool the output it missed", async () => {
    const { fake, service, events } = toolService();
    try {
      await service.start("/workspace");
      fake.emit({ type: "tool_execution_update", toolCallId: "call-1", toolName: "bash", partialResult: toolUpdate("hello") });
      fake.emit({ type: "tool_execution_update", toolCallId: "call-1", toolName: "bash", partialResult: toolUpdate("hello world") });

      // A browser joining now has missed everything published so far. The
      // join frames carry the complete output, so it starts from the same
      // place as the browsers that were already subscribed.
      const joinFrames = events.joinFramesFor("session-1");
      expect(joinFrames).toMatchObject([{ type: "tool.update", toolCallId: "call-1", text: "hello world" }]);
    } finally {
      await service.dispose();
    }
  });

  it("stops handing out join frames once the tool ends", async () => {
    const { fake, service, events } = toolService();
    try {
      await service.start("/workspace");
      fake.emit({ type: "tool_execution_update", toolCallId: "call-1", toolName: "bash", partialResult: toolUpdate("hello") });
      fake.emit({ type: "tool_execution_end", toolCallId: "call-1", toolName: "bash", result: toolUpdate("hello") });
      expect(events.joinFramesFor("session-1")).toEqual([]);
    } finally {
      await service.dispose();
    }
  });

  it("publishes the complete output with the tool's completion", async () => {
    const { fake, service, events } = toolService();
    try {
      await service.start("/workspace");
      fake.emit({ type: "tool_execution_update", toolCallId: "call-1", toolName: "bash", partialResult: toolUpdate("hello") });
      fake.emit({ type: "tool_execution_update", toolCallId: "call-1", toolName: "bash", partialResult: toolUpdate("hello world") });
      fake.emit({ type: "tool_execution_end", toolCallId: "call-1", toolName: "bash", result: toolUpdate("hello world") });
      const completion = events.sessionEvents.find(({ event }) => event.type === "tool.end");
      expect(completion?.event).toMatchObject({ type: "tool.end", text: "hello world" });
    } finally {
      await service.dispose();
    }
  });
});
