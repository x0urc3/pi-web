/**
 * Delta encoding for a tool's streamed output.
 *
 * The SDK's tool contract is state-based: `onUpdate` receives the tool's
 * whole output so far, not the difference since the last call
 * (earendil-works/pi `packages/agent/src/types.ts:463`,
 * `AgentToolUpdateCallback`). The bash tool fills it from a snapshot of
 * everything printed so far (`packages/coding-agent/src/core/tools/bash.ts`,
 * `emitOutputUpdate`), so publishing every update re-sends the output on a
 * growing schedule.
 *
 * This tracker keeps the portion already published for each tool call and
 * publishes only what arrived since. The event that carries the difference
 * says so explicitly, so a browser appends it, and a browser that predates
 * the event ignores it and still receives the complete output when the tool
 * ends.
 *
 * Output that is not append-only cannot be expressed as a difference, so the
 * tracker publishes it whole in that case.
 */

import type { SessionUiEvent } from "../../shared/apiTypes.js";

/** One tool's output, as the SDK reports it. */
export interface ToolOutputUpdate {
  readonly toolName: string;
  readonly toolCallId: string;
  /** The tool's full output so far, as plain text. */
  readonly text: string;
  /** The tool's full structured output so far, when it mirrors the text. */
  readonly content: unknown;
  readonly details: unknown;
}

/** A running tool's complete output, for a browser that joins mid-run. */
export interface ToolOutputSnapshot {
  readonly toolName: string;
  readonly toolCallId: string;
  readonly text: string;
  readonly content: unknown;
}

interface ToolStream {
  readonly sessionId: string;
  readonly toolName: string;
  readonly toolCallId: string;
  /** The output published so far, and therefore already held by browsers. */
  publishedText: string;
  /** The complete structured output, for a browser that joins mid-run. */
  publishedContent: unknown;
}

export class ToolOutputDeltaTracker {
  private readonly streams = new Map<string, ToolStream>();
  private readonly streamsBySession = new Map<string, Set<string>>();

  /**
   * The event to publish for a tool's output update.
   *
   * The first update of a tool call publishes the whole output, so a browser
   * that predates delta encoding sees the tool's output from the start. Later
   * updates publish the difference when the output grew by appending, and the
   * whole output again when it did not.
   */
  publish(sessionId: string, update: ToolOutputUpdate): SessionUiEvent {
    const stream = this.streams.get(update.toolCallId);
    // A difference needs the output to have grown by appending, and the
    // structured output to be a single text block so the difference has a
    // structured form. Output that reports anything else — an image, several
    // blocks — has no difference and is published whole.
    //
    // The structured check is also why one image ends delta encoding for that
    // tool call: the published content is no longer a single text block, so
    // every later update is published whole and the output grows on the
    // schedule it had before.
    const canDelta = stream !== undefined
      && update.text.startsWith(stream.publishedText)
      && isSingleTextBlock(stream.publishedContent)
      && isSingleTextBlock(update.content);
    if (!canDelta) {
      this.remember(sessionId, update);
      return {
        type: "tool.update",
        toolName: update.toolName,
        toolCallId: update.toolCallId,
        text: update.text,
        content: update.content,
        details: update.details,
      };
    }
    const delta = update.text.slice(stream.publishedText.length);
    stream.publishedText = update.text;
    stream.publishedContent = update.content;
    return {
      type: "tool.append",
      toolName: update.toolName,
      toolCallId: update.toolCallId,
      text: delta,
      content: [{ type: "text", text: delta }],
      details: update.details,
    };
  }

  /** Forget a tool call that ended. Its completion carries the whole output. */
  end(toolCallId: string): void {
    const stream = this.streams.get(toolCallId);
    if (stream === undefined) return;
    this.streams.delete(toolCallId);
    const siblings = this.streamsBySession.get(stream.sessionId);
    if (siblings === undefined) return;
    siblings.delete(toolCallId);
    if (siblings.size === 0) this.streamsBySession.delete(stream.sessionId);
  }

  /**
   * The tools still running in a session, with their complete output.
   *
   * A browser that joins mid-run needs the output it missed. The server
   * publishes it whole, as it published the first update, so the browser's
   * next difference continues where this leaves off.
   */
  snapshots(sessionId: string): readonly ToolOutputSnapshot[] {
    const toolCallIds = this.streamsBySession.get(sessionId);
    if (toolCallIds === undefined) return [];
    const snapshots: ToolOutputSnapshot[] = [];
    for (const toolCallId of toolCallIds) {
      const stream = this.streams.get(toolCallId);
      if (stream === undefined) continue;
      snapshots.push({
        toolName: stream.toolName,
        toolCallId: stream.toolCallId,
        text: stream.publishedText,
        content: stream.publishedContent,
      });
    }
    return snapshots;
  }

  /**
   * Forget every tool call of a session.
   *
   * The tracker holds each tool call's published output, so a session that
   * is closed or stopped without its tool calls reporting completion would
   * otherwise retain that output for the daemon's lifetime.
   */
  endSession(sessionId: string): void {
    const siblings = this.streamsBySession.get(sessionId);
    if (siblings === undefined) return;
    for (const toolCallId of siblings) this.streams.delete(toolCallId);
    this.streamsBySession.delete(sessionId);
  }

  /** Forget every tool call. */
  dispose(): void {
    this.streams.clear();
    this.streamsBySession.clear();
  }

  private remember(sessionId: string, update: ToolOutputUpdate): void {
    const existing = this.streams.get(update.toolCallId);
    const stream: ToolStream = existing ?? {
      sessionId,
      toolName: update.toolName,
      toolCallId: update.toolCallId,
      publishedText: "",
      publishedContent: undefined,
    };
    stream.publishedText = update.text;
    stream.publishedContent = update.content;
    this.streams.set(update.toolCallId, stream);
    const siblings = this.streamsBySession.get(sessionId);
    if (siblings === undefined) {
      this.streamsBySession.set(sessionId, new Set([update.toolCallId]));
      return;
    }
    siblings.add(update.toolCallId);
  }
}

/**
 * Whether the structured output is a single text block.
 *
 * Only then does a difference have a structured form: one text block a
 * browser can append to the block it holds. Output reported as several
 * blocks, or as a block that is not text, is published whole instead.
 */
function isSingleTextBlock(content: unknown): content is [{ type: "text"; text: string }] {
  if (!Array.isArray(content) || content.length !== 1) return false;
  const block: unknown = content[0];
  if (!isRecord(block)) return false;
  return block["type"] === "text" && typeof block["text"] === "string";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
