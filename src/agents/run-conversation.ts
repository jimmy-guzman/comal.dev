import type { ModelMessage, UIMessageStreamWriter } from "ai";

import { stepCountIs, streamText } from "ai";
import { nanoid } from "nanoid";

import type { AppUIMessage } from "@/lib/app-ui-message";

import { appRuntime } from "@/db/runtime";
import { persistChatStream } from "@/lib/chat/persist-stream";
import { openrouterForUser } from "@/lib/openrouter";

import type { LoadedFrame, RunStep } from "./orchestrator";
import type { AgentConfig } from "./types";

import { loadAgent } from "./index";
import { runFrame } from "./orchestrator";

const ROOT_STEP_CAP = 8;

const stepCapForDepth = (depth: number): number => {
  if (depth === 0) return ROOT_STEP_CAP;

  if (depth >= 2) return 2;

  return 4;
};

const toLoadedFrame = (agent: AgentConfig, depth: number): LoadedFrame => {
  return {
    modelId: agent.defaultModelId,
    stepCap: stepCapForDepth(depth),
    subAgents: agent.subAgents,
    systemPrompt: agent.systemPrompt,
    tools: agent.tools,
  };
};

interface RunConversationArgs {
  conversationId: string;
  maxOutputTokens?: number;
  messages: ModelMessage[];
  onStreamError?: (error: unknown) => string;
  originalMessages?: AppUIMessage[];
  ownerId: string;
  rootAgent: AgentConfig;
  /** The conversation's model, which can differ from the agent's default. */
  rootModelId: string;
  /** The root system prompt after route augmentation (timezone, memory block). */
  rootSystemPrompt: string;
  sandbox: boolean;
  writer?: UIMessageStreamWriter<AppUIMessage>;
}

interface RunConversationResult {
  costMicrodollars: number;
  text: string;
}

/**
 * Runs a conversation turn as a stack of agent frames. The root frame is the
 * top-level agent; each execute-less sub-agent call is run as a child frame
 * (any depth) and its result injected back. Every frame's events persist to
 * `chat_event` (root with `parentToolCallId = null`, children under the spawning
 * tool call), so the whole nested run is reconstructable. Costs are summed across
 * frames; the caller records spend once.
 */
export const runConversation = async (
  args: RunConversationArgs,
): Promise<RunConversationResult> => {
  const openrouter = await appRuntime.runPromise(openrouterForUser(args.ownerId));

  let totalCost = 0;

  const runStep: RunStep = async ({ frame, frameId, messages, parentToolCallId }) => {
    const result = streamText({
      maxOutputTokens: args.maxOutputTokens,
      messages,
      model: openrouter(frame.modelId),
      stopWhen: stepCountIs(frame.stepCap),
      system: frame.systemPrompt,
      tools: frame.tools,
    });

    // Only the root frame streams to the top-level UI; child transcripts persist
    // under the spawning tool call and render nested on load.
    if (args.writer && parentToolCallId === null) {
      args.writer.merge(
        result.toUIMessageStream({
          onError: args.onStreamError,
          originalMessages: args.originalMessages,
        }),
      );
    }

    const { costMicrodollars } = await persistChatStream({
      conversationId: args.conversationId,
      frameId,
      fullStream: result.fullStream,
      messageId: nanoid(),
      modelId: frame.modelId,
      parentToolCallId,
    });

    if (costMicrodollars !== null) totalCost += costMicrodollars;

    const [toolCalls, toolResults, response, text] = await Promise.all([
      result.toolCalls,
      result.toolResults,
      result.response,
      result.text,
    ]);

    return { responseMessages: response.messages, text, toolCalls, toolResults };
  };

  const { text } = await runFrame(
    {
      loadFrame: async (childAgentId, depth) => {
        const child = await appRuntime.runPromise(
          loadAgent(childAgentId, args.ownerId, { depth, sandbox: args.sandbox }),
        );

        return toLoadedFrame(child, depth);
      },
      onSubagentResult: (toolCallId, text) => {
        args.writer?.write({
          dynamic: true,
          output: { text },
          toolCallId,
          type: "tool-output-available",
        });
      },
      runStep,
    },
    {
      depth: 0,
      frame: {
        modelId: args.rootModelId,
        stepCap: ROOT_STEP_CAP,
        subAgents: args.rootAgent.subAgents,
        systemPrompt: args.rootSystemPrompt,
        tools: args.rootAgent.tools,
      },
      frameId: null,
      messages: args.messages,
      parentToolCallId: null,
    },
  );

  return { costMicrodollars: totalCost, text };
};
