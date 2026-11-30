import { describe, expect, it } from "vitest";
import { ToolOutputDeltaTracker } from "./toolOutputDeltaTracker.js";

/** The SDK's shape for a tool's output: one text block carrying the output. */
function output(text: string): unknown {
  return [{ type: "text", text }];
}

function update(text: string, toolCallId = "call-1") {
  return {
    toolName: "bash",
    toolCallId,
    text,
    content: output(text),
    details: { truncated: false },
  };
}

describe("ToolOutputDeltaTracker", () => {
  it("publishes the whole output for the first update of a tool call", () => {
    const tracker = new ToolOutputDeltaTracker();
    const event = tracker.publish("session-1", update("hello"));
    expect(event).toMatchObject({ type: "tool.update", text: "hello" });
  });

  it("publishes only the difference for later updates", () => {
    const tracker = new ToolOutputDeltaTracker();
    tracker.publish("session-1", update("hello"));
    const event = tracker.publish("session-1", update("hello world"));
    expect(event).toMatchObject({ type: "tool.append", text: " world" });
  });

  it("publishes the difference as a single text block", () => {
    const tracker = new ToolOutputDeltaTracker();
    tracker.publish("session-1", update("hello"));
    const event = tracker.publish("session-1", update("hello world"));
    expect(event).toMatchObject({ content: [{ type: "text", text: " world" }] });
  });

  it("publishes the whole output when the output did not grow by appending", () => {
    const tracker = new ToolOutputDeltaTracker();
    tracker.publish("session-1", update("hello"));
    // A tool that rewrites its output cannot be expressed as a difference.
    const event = tracker.publish("session-1", update("goodbye"));
    expect(event).toMatchObject({ type: "tool.update", text: "goodbye" });
  });

  it("publishes the whole output when the structured output is not a single text block", () => {
    const tracker = new ToolOutputDeltaTracker();
    tracker.publish("session-1", update("hello"));
    const event = tracker.publish("session-1", {
      ...update("hello world"),
      content: [{ type: "text", text: "hello" }, { type: "text", text: " world" }],
    });
    expect(event).toMatchObject({ type: "tool.update" });
  });

  it("publishes the whole output when the structured output is not text", () => {
    const tracker = new ToolOutputDeltaTracker();
    tracker.publish("session-1", update("hello"));
    const event = tracker.publish("session-1", { ...update("hello world"), content: [{ type: "image", data: "AQID" }] });
    expect(event).toMatchObject({ type: "tool.update" });
  });

  it("tracks each tool call separately", () => {
    const tracker = new ToolOutputDeltaTracker();
    tracker.publish("session-1", update("one", "call-1"));
    tracker.publish("session-1", update("two", "call-2"));
    const event = tracker.publish("session-1", update("one more", "call-1"));
    expect(event).toMatchObject({ type: "tool.append", text: " more" });
  });

  it("reports the complete output of the tools still running in a session", () => {
    const tracker = new ToolOutputDeltaTracker();
    tracker.publish("session-1", update("hello", "call-1"));
    tracker.publish("session-1", update("hello world", "call-1"));
    tracker.publish("session-2", update("other", "call-2"));
    expect(tracker.snapshots("session-1")).toEqual([
      { toolName: "bash", toolCallId: "call-1", text: "hello world", content: output("hello world") },
    ]);
  });

  it("forgets a tool call that ended", () => {
    const tracker = new ToolOutputDeltaTracker();
    tracker.publish("session-1", update("hello", "call-1"));
    tracker.end("call-1");
    expect(tracker.snapshots("session-1")).toEqual([]);
  });

  it("publishes the whole output again for a tool call that restarts", () => {
    const tracker = new ToolOutputDeltaTracker();
    tracker.publish("session-1", update("hello"));
    tracker.end("call-1");
    const event = tracker.publish("session-1", update("fresh"));
    expect(event).toMatchObject({ type: "tool.update", text: "fresh" });
  });

  it("forgets every tool call of a session", () => {
    const tracker = new ToolOutputDeltaTracker();
    tracker.publish("session-1", update("hello", "call-1"));
    tracker.publish("session-2", update("other", "call-2"));
    tracker.endSession("session-1");
    expect(tracker.snapshots("session-1")).toEqual([]);
    expect(tracker.snapshots("session-2")).toHaveLength(1);
  });

  it("forgets every tool call when disposed", () => {
    const tracker = new ToolOutputDeltaTracker();
    tracker.publish("session-1", update("hello"));
    tracker.dispose();
    expect(tracker.snapshots("session-1")).toEqual([]);
  });
});
