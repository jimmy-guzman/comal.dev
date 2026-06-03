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
