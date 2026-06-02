export interface ChatStreamContext {
  conversationId: string;
  modelId: string;
  /**
   * Per-turn record of sub-agent invocations, keyed by `alias\nprompt`, used to
   * short-circuit a parent that re-delegates the same instruction with no progress.
   */
  subagentCalls: Map<string, number>;
}
