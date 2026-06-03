import { describe, expect, it } from "vitest";

import { CHAT_EVENT_TYPES, validateEventPayload } from "./events";

describe("orchestration event payloads", () => {
  it("should register the orchestration event types", () => {
    expect(CHAT_EVENT_TYPES.has("frame-pushed")).toBe(true);
    expect(CHAT_EVENT_TYPES.has("frame-finished")).toBe(true);
    expect(CHAT_EVENT_TYPES.has("run-paused")).toBe(true);
  });

  it("should validate a frame-pushed payload", () => {
    const payload = {
      alias: "researcher",
      childAgentId: "agent-2",
      childModelId: "google/gemini-2.5-flash",
      depth: 1,
      frameId: "frame-1",
      parentFrameId: null,
      prompt: "find the latest releases",
      toolCallId: "call-1",
    };

    expect(validateEventPayload("frame-pushed", payload)).toStrictEqual(payload);
  });

  it("should validate a frame-finished payload", () => {
    const payload = {
      frameId: "frame-1",
      resultText: "done",
      status: "done" as const,
      toolCallId: "call-1",
    };

    expect(validateEventPayload("frame-finished", payload)).toStrictEqual(payload);
  });

  it("should validate a run-paused payload", () => {
    const payload = {
      frameId: "frame-1",
      innerApprovalId: "appr-1",
      innerToolCallId: "call-2",
      innerToolName: "web-search",
      kind: "inner-tool" as const,
      surfacedApprovalId: "appr-surfaced-1",
    };

    expect(validateEventPayload("run-paused", payload)).toStrictEqual(payload);
  });

  it("should reject a frame-finished payload with an unknown status", () => {
    expect(() => {
      validateEventPayload("frame-finished", {
        frameId: "frame-1",
        resultText: "x",
        status: "weird",
        toolCallId: "call-1",
      });
    }).toThrow(/invalid/i);
  });
});
