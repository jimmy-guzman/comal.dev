import type { ModelMessage, ToolSet } from "ai";

import { SUBAGENT_PREFIX } from "@/lib/subagent-prefix";

/**
 * The orchestrator drives a stack of agent frames. Sub-agent tools are
 * execute-less: when the model calls one, `streamText` stops the loop and yields
 * the call to us. We run the child frame, inject a tool-result, and resume the
 * parent. The recursion gives arbitrary depth, and (later stages) makes an
 * approval at any depth a uniform suspend/resume of the same stack.
 *
 * This module holds the pure pieces of that loop. The streaming driver is wired
 * into the chat route and eval runner in a later step.
 */

export const isSubagentToolName = (toolName: string): boolean => {
  return toolName.startsWith(SUBAGENT_PREFIX);
};

export const subagentAlias = (toolName: string): string => {
  return toolName.startsWith(SUBAGENT_PREFIX) ? toolName.slice(SUBAGENT_PREFIX.length) : toolName;
};

export interface PendingSubagentCall {
  alias: string;
  input: unknown;
  toolCallId: string;
  toolName: string;
}

/**
 * The sub-agent tool calls a frame's step produced that have no result yet,
 * i.e. the execute-less calls that stopped the loop and need a child run.
 */
export const pendingSubagentCalls = (
  toolCalls: readonly { input?: unknown; toolCallId: string; toolName: string }[],
  resolvedToolCallIds: ReadonlySet<string>,
): PendingSubagentCall[] => {
  return toolCalls.flatMap((call) => {
    if (!isSubagentToolName(call.toolName)) return [];

    if (resolvedToolCallIds.has(call.toolCallId)) return [];

    return [
      {
        alias: subagentAlias(call.toolName),
        input: call.input,
        toolCallId: call.toolCallId,
        toolName: call.toolName,
      },
    ];
  });
};

/**
 * The tool-result message that resumes a parent frame after its sub-agent call
 * has been run by the orchestrator. Mirrors the shape the old `toModelOutput`
 * handed the parent model: the sub-agent's final text.
 */
export const subagentResultMessage = (call: PendingSubagentCall, text: string): ModelMessage => {
  return {
    content: [
      {
        output: { type: "text", value: text },
        toolCallId: call.toolCallId,
        toolName: call.toolName,
        type: "tool-result",
      },
    ],
    role: "tool",
  };
};

/**
 * Reads the sub-agent tool calls out of a model step's content, regardless of
 * whether they arrive as typed tool-call parts or the looser streamed shape.
 */
export const subagentCallsFromContent = (
  content: readonly { input?: unknown; toolCallId?: string; toolName?: string; type: string }[],
): { input: unknown; toolCallId: string; toolName: string }[] => {
  return content.flatMap((part) => {
    if (part.type !== "tool-call") return [];

    if (typeof part.toolCallId !== "string" || typeof part.toolName !== "string") return [];

    return [{ input: part.input, toolCallId: part.toolCallId, toolName: part.toolName }];
  });
};

export const subagentToolNames = (tools: ToolSet): string[] => {
  return Object.keys(tools).filter((name) => isSubagentToolName(name));
};

export interface SubAgentSpec {
  childAgentId: string;
  needsApproval: boolean;
  toolName: string;
}

export interface LoadedFrame {
  modelId: string;
  stepCap: number;
  subAgents: SubAgentSpec[];
  systemPrompt: string;
  tools: ToolSet;
}

export interface StepOutcome {
  responseMessages: ModelMessage[];
  text: string;
  toolCalls: { input?: unknown; toolCallId: string; toolName: string }[];
  toolResults: { toolCallId: string }[];
}

/**
 * Runs one model step for a frame: the parent/child `messages` go to the model,
 * and we get back the assistant turn (response messages, text, the tool calls and
 * which of them already have results). The route binds this to `streamText`; tests
 * bind a stub so the orchestration logic is exercised without a real model.
 */
export type RunStep = (input: {
  frame: LoadedFrame;
  frameId: null | string;
  messages: ModelMessage[];
  parentToolCallId: null | string;
}) => Promise<StepOutcome>;

type LoadFrame = (childAgentId: string, depth: number) => Promise<LoadedFrame>;

export interface RunFrameContext {
  loadFrame: LoadFrame;
  onSubagentResult?: (toolCallId: string, text: string) => void;
  runStep: RunStep;
}

interface RunFrameArgs {
  depth: number;
  frame: LoadedFrame;
  frameId: null | string;
  messages: ModelMessage[];
  parentToolCallId: null | string;
}

const promptFromInput = (input: unknown): string => {
  if (typeof input !== "object" || input === null || !("prompt" in input)) return "";

  const { prompt } = input;

  return typeof prompt === "string" ? prompt : "";
};

/**
 * Drives one agent frame to completion. Sub-agent calls are execute-less, so a
 * step that produces one returns it without a result; we run the child frame
 * (recursively, to any depth), inject the child's text as the tool-result, and
 * re-run the parent until it finishes with no pending sub-agent calls.
 */
export const runFrame = async (
  ctx: RunFrameContext,
  args: RunFrameArgs,
): Promise<{ text: string }> => {
  let messages = [...args.messages];
  let lastText = "";

  for (;;) {
    const outcome = await ctx.runStep({
      frame: args.frame,
      frameId: args.frameId,
      messages,
      parentToolCallId: args.parentToolCallId,
    });

    if (outcome.text.length > 0) lastText = outcome.text;

    messages = [...messages, ...outcome.responseMessages];

    const resolved = new Set(outcome.toolResults.map((result) => {
      return result.toolCallId;
    }));
    const pending = pendingSubagentCalls(outcome.toolCalls, resolved);

    if (pending.length === 0) return { text: lastText };

    for (const call of pending) {
      const spec = args.frame.subAgents.find((entry) => {
        return entry.toolName === call.toolName;
      });

      if (!spec) {
        messages = [...messages, subagentResultMessage(call, "")];
        continue;
      }

      const childFrame = await ctx.loadFrame(spec.childAgentId, args.depth + 1);
      const child = await runFrame(ctx, {
        depth: args.depth + 1,
        frame: childFrame,
        frameId: call.toolCallId,
        messages: [{ content: promptFromInput(call.input), role: "user" }],
        parentToolCallId: call.toolCallId,
      });

      ctx.onSubagentResult?.(call.toolCallId, child.text);
      messages = [...messages, subagentResultMessage(call, child.text)];
    }
  }
};
