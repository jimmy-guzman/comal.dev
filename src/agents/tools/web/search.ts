import { tool } from "ai";
import { z } from "zod";

import type { ToolContext } from "../types";

import { formatResultsAsMarkdown } from "./search-providers/format";
import { tavilyProvider } from "./search-providers/tavily";

export const buildWebSearch = (_config: unknown, context: ToolContext) => {
  return tool({
    description:
      "Search the web for current information. Returns a markdown list of titles, URLs, and snippets. Use `web-fetch` to retrieve the full content of a specific result if needed.",
    execute: async ({ maxResults, query }) => {
      const apiKey = await context.getCredential("tavily");

      if (!apiKey) {
        return {
          error:
            "Tavily is not configured for this user. Ask the user to set their Tavily API key at /settings/connections, or contact the platform admin.",
          query,
        };
      }

      const data = await tavilyProvider.search({ apiKey, maxResults, query });

      return { content: formatResultsAsMarkdown(data), query };
    },
    inputSchema: z.object({
      maxResults: z
        .number()
        .min(1)
        .max(10)
        .default(5)
        .describe("Number of results to return (1-10). Defaults to 5."),
      query: z.string().describe("The search query."),
    }),
  });
};
