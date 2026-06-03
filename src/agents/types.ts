import type { ToolSet } from "ai";

import type { SubAgentSpec } from "./orchestrator";

export interface AgentConfig {
  defaultModelId: string;
  description: string;
  /** Stable slug used as the agentId FK in conversations and as the URL segment. */
  id: string;
  name: string;
  /** Execute-less sub-agent edges; the orchestrator runs these as child frames. */
  subAgents: SubAgentSpec[];
  systemPrompt: string;
  tools: ToolSet;
  versionId: null | string;
}
