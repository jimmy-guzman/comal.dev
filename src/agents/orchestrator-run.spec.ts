import type { ModelMessage } from "ai";

import { describe, expect, it, vi } from "vitest";

import type { LoadedFrame, RunStep, StepOutcome } from "./orchestrator";

import { runFrame } from "./orchestrator";

const frame = (overrides: Partial<LoadedFrame> = {}): LoadedFrame => {
  return {
    modelId: "m",
    stepCap: 8,
    subAgents: [],
    systemPrompt: "be helpful",
    tools: {},
    ...overrides,
  };
};

const step = (overrides: Partial<StepOutcome> = {}): StepOutcome => {
  return { responseMessages: [], text: "", toolCalls: [], toolResults: [], ...overrides };
};

describe("runFrame", () => {
  it("should return the frame's final text when there are no sub-agent calls", async () => {
    const runStep: RunStep = vi.fn(() => {
      return Promise.resolve(step({ text: "hello" }));
    });

    const result = await runFrame(
      { loadFrame: vi.fn(), runStep },
      { depth: 0, frame: frame(), frameId: "root", messages: [], parentToolCallId: null },
    );

    expect(result.text).toBe("hello");
    expect(runStep).toHaveBeenCalledOnce();
  });

  it("should run a sub-agent, inject its text, and resume the parent", async () => {
    const rootFrame = frame({
      subAgents: [
        { childAgentId: "child-agent", needsApproval: false, toolName: "subagent_helper" },
      ],
    });

    const calls: { frameId: null | string; messages: ModelMessage[] }[] = [];

    const runStep: RunStep = ({ frame: f, frameId, messages }) => {
      calls.push({ frameId, messages });

      // Root's first step delegates; the child answers; the root's second step
      // (after the injected tool-result) produces the final text.
      if (f.subAgents.length > 0 && messages.length === 1) {
        return Promise.resolve(
          step({
            toolCalls: [
              {
                input: { prompt: "look it up" },
                toolCallId: "call-1",
                toolName: "subagent_helper",
              },
            ],
          }),
        );
      }

      if (f.subAgents.length === 0) {
        return Promise.resolve(step({ text: "the child answer" }));
      }

      return Promise.resolve(step({ text: "final: the child answer" }));
    };

    const loadFrame = vi.fn(() => Promise.resolve(frame()));

    const onSubagentResult = vi.fn();

    const result = await runFrame(
      { loadFrame, onSubagentResult, runStep },
      {
        depth: 0,
        frame: rootFrame,
        frameId: "root",
        messages: [{ content: "research", role: "user" }],
        parentToolCallId: null,
      },
    );

    expect(result.text).toBe("final: the child answer");
    expect(loadFrame).toHaveBeenCalledWith("child-agent", 1);
    expect(onSubagentResult).toHaveBeenCalledWith("call-1", "the child answer");

    // The child frame ran under the call's id as its frameId, with the prompt.
    const childCall = calls.find((c) => c.frameId === "call-1");

    expect(childCall?.messages).toStrictEqual([{ content: "look it up", role: "user" }]);
  });

  it("should inject an empty result for an unknown sub-agent alias", async () => {
    const rootFrame = frame({
      subAgents: [{ childAgentId: "x", needsApproval: false, toolName: "subagent_known" }],
    });

    let stepN = 0;

    const runStep: RunStep = () => {
      stepN += 1;

      if (stepN === 1) {
        return Promise.resolve(
          step({ toolCalls: [{ input: {}, toolCallId: "c1", toolName: "subagent_missing" }] }),
        );
      }

      return Promise.resolve(step({ text: "done" }));
    };

    const loadFrame = vi.fn();

    const result = await runFrame(
      { loadFrame, runStep },
      { depth: 0, frame: rootFrame, frameId: "root", messages: [], parentToolCallId: null },
    );

    expect(result.text).toBe("done");
    expect(loadFrame).not.toHaveBeenCalled();
  });
});
