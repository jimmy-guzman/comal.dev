import type { Tool } from "ai";

import { tool } from "ai";
import { z } from "zod";

interface SubagentLink {
  alias: string;
  childAgentId: string;
  descriptionOverride: null | string;
}

interface BuildSubagentToolArgs {
  childDescription: string;
  childName: string;
  link: SubagentLink;
  needsApproval: boolean;
}

const inputSchema = z.object({
  prompt: z.string().min(1).describe("The instruction for the sub-agent to carry out."),
});

const outputSchema = z.object({
  text: z.string().describe("The sub-agent's final answer."),
});

const buildDescription = (args: {
  childDescription: string;
  childName: string;
  override: null | string;
}) => {
  if (args.override && args.override.trim().length > 0) {
    return args.override.trim();
  }

  const base = args.childDescription.trim();
  const fallback = `Delegate a task to the "${args.childName}" sub-agent.`;

  return base.length > 0 ? base : fallback;
};

/**
 * A sub-agent is an execute-less tool: it has no `execute`, so when the model
 * calls it `streamText` stops the loop and yields the call to the orchestrator,
 * which runs the child agent as its own frame and injects the result. `needsApproval`
 * gates the delegation (the parent pauses for the human before the sub-agent runs).
 */
export const buildSubagentTool = ({
  childDescription,
  childName,
  link,
  needsApproval,
}: BuildSubagentToolArgs): Tool => {
  return tool({
    description: buildDescription({
      childDescription,
      childName,
      override: link.descriptionOverride,
    }),
    inputSchema,
    needsApproval,
    outputSchema,
  });
};
