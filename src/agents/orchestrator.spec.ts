import { describe, expect, it } from "vitest";

import {
  isSubagentToolName,
  pendingSubagentCalls,
  subagentAlias,
  subagentCallsFromContent,
  subagentResultMessage,
  subagentToolNames,
} from "./orchestrator";

describe("isSubagentToolName / subagentAlias", () => {
  it("should recognize and strip the subagent prefix", () => {
    expect(isSubagentToolName("subagent_researcher")).toBe(true);
    expect(isSubagentToolName("web-search")).toBe(false);
    expect(subagentAlias("subagent_researcher")).toBe("researcher");
    expect(subagentAlias("web-search")).toBe("web-search");
  });
});

describe("pendingSubagentCalls", () => {
  it("should return only unresolved sub-agent calls", () => {
    const calls = [
      { input: { prompt: "go" }, toolCallId: "c1", toolName: "subagent_researcher" },
      { input: {}, toolCallId: "c2", toolName: "web-search" },
      { input: { prompt: "again" }, toolCallId: "c3", toolName: "subagent_summarizer" },
    ];

    const pending = pendingSubagentCalls(calls, new Set(["c3"]));

    expect(pending).toStrictEqual([
      {
        alias: "researcher",
        input: { prompt: "go" },
        toolCallId: "c1",
        toolName: "subagent_researcher",
      },
    ]);
  });

  it("should return empty when there are no sub-agent calls", () => {
    expect(
      pendingSubagentCalls([{ toolCallId: "c", toolName: "web-search" }], new Set()),
    ).toStrictEqual([]);
  });
});

describe("subagentResultMessage", () => {
  it("should build a tool-result message carrying the sub-agent text", () => {
    const message = subagentResultMessage(
      { alias: "researcher", input: {}, toolCallId: "c1", toolName: "subagent_researcher" },
      "the answer",
    );

    expect(message).toStrictEqual({
      content: [
        {
          output: { type: "text", value: "the answer" },
          toolCallId: "c1",
          toolName: "subagent_researcher",
          type: "tool-result",
        },
      ],
      role: "tool",
    });
  });
});

describe("subagentCallsFromContent", () => {
  it("should extract tool-call parts and ignore others", () => {
    const content = [
      { type: "text" },
      {
        input: { prompt: "go" },
        toolCallId: "c1",
        toolName: "subagent_researcher",
        type: "tool-call",
      },
      { toolCallId: "c2", type: "tool-call" },
    ];

    expect(subagentCallsFromContent(content)).toStrictEqual([
      { input: { prompt: "go" }, toolCallId: "c1", toolName: "subagent_researcher" },
    ]);
  });
});

describe("subagentToolNames", () => {
  it("should list only sub-agent tool keys", () => {
    const names = subagentToolNames({
      subagent_researcher: {},
      subagent_summarizer: {},
      "web-search": {},
    } as never);

    expect(names.toSorted()).toStrictEqual(["subagent_researcher", "subagent_summarizer"]);
  });
});
