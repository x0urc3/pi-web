import { describe, expect, it } from "vitest";
import { applyTranscriptEvent } from "./chatTranscript";
import type { ChatLine } from "./chatTypes";

function started(): ChatLine[] {
  return applyTranscriptEvent([], { type: "tool.start", toolName: "bash", toolCallId: "call-1", summary: "ls" }) ?? [];
}

function toolPart(messages: ChatLine[]) {
  const part = messages.at(0)?.parts.at(0);
  if (part?.type !== "toolExecution") throw new Error("expected a tool execution part");
  return part;
}

describe("tool output deltas", () => {
  it("appends a difference to the output the browser holds", () => {
    let messages = started();
    messages = applyTranscriptEvent(messages, { type: "tool.update", toolName: "bash", toolCallId: "call-1", text: "hello" }) ?? messages;
    messages = applyTranscriptEvent(messages, { type: "tool.append", toolName: "bash", toolCallId: "call-1", text: " world" }) ?? messages;
    expect(toolPart(messages).resultText).toBe("hello world");
  });

  it("appends a difference to the structured output the browser holds", () => {
    let messages = started();
    messages = applyTranscriptEvent(messages, {
      type: "tool.update",
      toolName: "bash",
      toolCallId: "call-1",
      text: "hello",
      content: [{ type: "text", text: "hello" }],
    }) ?? messages;
    messages = applyTranscriptEvent(messages, {
      type: "tool.append",
      toolName: "bash",
      toolCallId: "call-1",
      text: " world",
      content: [{ type: "text", text: " world" }],
    }) ?? messages;
    expect(toolPart(messages).content).toEqual([{ type: "text", text: "hello world" }]);
  });

  it("replaces the output when the server publishes it whole", () => {
    let messages = started();
    messages = applyTranscriptEvent(messages, { type: "tool.update", toolName: "bash", toolCallId: "call-1", text: "hello" }) ?? messages;
    messages = applyTranscriptEvent(messages, { type: "tool.update", toolName: "bash", toolCallId: "call-1", text: "goodbye" }) ?? messages;
    expect(toolPart(messages).resultText).toBe("goodbye");
  });

  it("replaces the structured output that a difference cannot be placed in", () => {
    let messages = started();
    messages = applyTranscriptEvent(messages, {
      type: "tool.update",
      toolName: "bash",
      toolCallId: "call-1",
      text: "hello",
      content: [{ type: "text", text: "hello" }],
    }) ?? messages;
    messages = applyTranscriptEvent(messages, {
      type: "tool.append",
      toolName: "bash",
      toolCallId: "call-1",
      text: " world",
      content: [{ type: "image", data: "AQID" }],
    }) ?? messages;
    expect(toolPart(messages).content).toEqual([{ type: "image", data: "AQID" }]);
  });

  it("marks a running tool as running", () => {
    let messages = started();
    messages = applyTranscriptEvent(messages, { type: "tool.append", toolName: "bash", toolCallId: "call-1", text: "output" }) ?? messages;
    expect(toolPart(messages).status).toBe("running");
  });

  it("keeps the tool output the completion event carries", () => {
    let messages = started();
    messages = applyTranscriptEvent(messages, { type: "tool.update", toolName: "bash", toolCallId: "call-1", text: "hello" }) ?? messages;
    messages = applyTranscriptEvent(messages, { type: "tool.append", toolName: "bash", toolCallId: "call-1", text: " world" }) ?? messages;
    messages = applyTranscriptEvent(messages, { type: "tool.end", toolName: "bash", toolCallId: "call-1", text: "hello world", isError: false }) ?? messages;
    expect(toolPart(messages).resultText).toBe("hello world");
    expect(toolPart(messages).status).toBe("success");
  });
});
