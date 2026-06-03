import type { ToolSet } from "ai";

import { and, desc, eq } from "drizzle-orm";
import { Effect } from "effect";

import { appRuntime } from "@/db/runtime";
import { agent, agentSubagent, agentTool, agentVersion } from "@/db/schemas/agent-schema";
import { Database, runQuery } from "@/db/service";
import { Credentials } from "@/lib/credentials/service";
import { AgentNotFoundError } from "@/lib/errors";
import { SUBAGENT_PREFIX } from "@/lib/subagent-prefix";

import type { SubAgentSpec } from "./orchestrator";
import type { ToolContext } from "./tools/types";
import type { AgentConfig } from "./types";

import { configuredPermission, resolvePermission } from "./permission";
import { sandboxToolSet } from "./sandbox";
import { buildSubagentTool } from "./subagent";
import { buildTool } from "./tools/build";
import { tools as toolRegistry } from "./tools/registry";

const MAX_DEPTH = 2;

const buildToolsRecord = (
  rows: { config: unknown; toolId: string }[],
  depth: number,
  context: ToolContext,
  connectedProviders: ReadonlySet<string>,
) => {
  return Effect.gen(function* () {
    const result: ToolSet = {};

    for (const row of rows) {
      const def = toolRegistry.get(row.toolId);

      if (!def) {
        yield* Effect.logWarning(`unknown tool id "${row.toolId}", skipping`);
        continue;
      }

      if (def.requiredConnection && !connectedProviders.has(def.requiredConnection)) {
        yield* Effect.logDebug(
          `tool "${row.toolId}" filtered: missing connection "${def.requiredConnection}"`,
        );
        continue;
      }

      const validation = def.configSchema["~standard"].validate(row.config);

      if (validation instanceof Promise) {
        yield* Effect.logWarning(`async config validation not supported for "${row.toolId}"`);
        continue;
      }

      let config: unknown;

      if (validation.issues) {
        yield* Effect.logWarning(
          `invalid config for "${row.toolId}", falling back to default`,
        ).pipe(Effect.annotateLogs({ issues: validation.issues }));
        config = def.defaultConfig;
      } else {
        config = validation.value;
      }

      const permission = resolvePermission({
        configured: configuredPermission(config),
        depth,
      });

      const built = buildTool(row.toolId, config, context);

      if (!built) {
        yield* Effect.logWarning(`no builder registered for "${row.toolId}", skipping`);
        continue;
      }

      result[row.toolId] = { ...built, needsApproval: permission === "ask" };
    }

    return result;
  });
};

const loadSubagentTools = (parentId: string, parentDepth: number) => {
  return Effect.gen(function* () {
    const db = yield* Database;

    const rows = yield* runQuery(() => {
      return db
        .select({
          alias: agentSubagent.alias,
          childAgentId: agentSubagent.childAgentId,
          childDescription: agent.description,
          childName: agent.name,
          descriptionOverride: agentSubagent.descriptionOverride,
          permission: agentSubagent.permission,
        })
        .from(agentSubagent)
        .innerJoin(agent, eq(agent.id, agentSubagent.childAgentId))
        .where(eq(agentSubagent.parentAgentId, parentId));
    });

    const tools: ToolSet = {};
    const specs: SubAgentSpec[] = [];

    for (const row of rows) {
      const needsApproval =
        resolvePermission({ configured: row.permission, depth: parentDepth }) === "ask";
      const toolName = `${SUBAGENT_PREFIX}${row.alias}`;

      tools[toolName] = buildSubagentTool({
        childDescription: row.childDescription ?? "",
        childName: row.childName,
        link: {
          alias: row.alias,
          childAgentId: row.childAgentId,
          descriptionOverride: row.descriptionOverride,
        },
        needsApproval,
      });

      specs.push({ childAgentId: row.childAgentId, needsApproval, toolName });
    }

    return { specs, tools };
  });
};

interface LoadAgentOptions {
  depth?: number;
  sandbox?: boolean;
}

export const loadAgent = (agentId: string, userId: string, options: LoadAgentOptions = {}) => {
  const depth = options.depth ?? 0;
  const sandbox = options.sandbox ?? false;

  return Effect.gen(function* () {
    if (depth > MAX_DEPTH) {
      return yield* Effect.die(`loadAgent depth ${depth} exceeds max ${MAX_DEPTH}`);
    }

    const db = yield* Database;

    const rows = yield* runQuery(() => {
      return db
        .select({
          defaultModelId: agent.defaultModelId,
          description: agent.description,
          id: agent.id,
          name: agent.name,
          systemPrompt: agent.systemPrompt,
        })
        .from(agent)
        .where(and(eq(agent.id, agentId), eq(agent.userId, userId)))
        .limit(1);
    });

    const row = rows.at(0);

    if (!row) {
      return yield* Effect.fail(new AgentNotFoundError({ agentId, message: "Agent not found." }));
    }

    const [toolRows, versionRows] = yield* Effect.all(
      [
        runQuery(() => {
          return db
            .select({ config: agentTool.config, toolId: agentTool.toolId })
            .from(agentTool)
            .where(eq(agentTool.agentId, agentId));
        }),
        runQuery(() => {
          return db
            .select({ id: agentVersion.id })
            .from(agentVersion)
            .where(eq(agentVersion.agentId, agentId))
            .orderBy(desc(agentVersion.createdAt))
            .limit(1);
        }),
      ],
      { concurrency: "unbounded" },
    );

    const connectedProviders = yield* Credentials.connectedProviderIds(userId);

    const toolContext: ToolContext = {
      agentId,
      getCredential: (providerId) => {
        return appRuntime.runPromise(Credentials.get(userId, providerId));
      },
      userId,
    };
    const toolsRecord = yield* buildToolsRecord(toolRows, depth, toolContext, connectedProviders);

    const subagents =
      depth < MAX_DEPTH
        ? yield* loadSubagentTools(agentId, depth)
        : { specs: [], tools: {} satisfies ToolSet };

    const tools = { ...toolsRecord, ...subagents.tools };

    return {
      defaultModelId: row.defaultModelId,
      description: row.description ?? "",
      id: row.id,
      name: row.name,
      subAgents: subagents.specs,
      systemPrompt: row.systemPrompt,
      tools: sandbox ? sandboxToolSet(tools) : tools,
      versionId: versionRows.at(0)?.id ?? null,
    } satisfies AgentConfig;
  }).pipe(
    Effect.withLogSpan("loadAgent"),
    Effect.annotateLogs({ agentId, depth, sandbox, userId }),
  );
};
