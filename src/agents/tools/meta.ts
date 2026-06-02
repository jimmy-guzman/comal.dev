import { z } from "zod";

import type { ProviderId } from "@/lib/credentials/providers";

export const groups = {
  agents: { id: "agents", label: "Agents" },
  core: { id: "core", label: "Core" },
  cost: { id: "cost", label: "Cost" },
  evals: { id: "evals", label: "Evals" },
  github: { id: "github", label: "GitHub" },
  memory: { id: "memory", label: "Memory" },
  tmdb: { id: "tmdb", label: "TMDB" },
  traces: { id: "traces", label: "Traces" },
  web: { id: "web", label: "Web" },
  wikidata: { id: "wikidata", label: "Wikidata" },
} as const satisfies Record<string, { id: string; label: string }>;

type ToolGroupId = keyof typeof groups;

export interface ToolMetadata<TConfig extends z.ZodRawShape = z.ZodRawShape> {
  access: "read" | "read-write" | "write";
  configSchema: z.ZodObject<TConfig>;
  defaultConfig: z.infer<z.ZodObject<TConfig>>;
  description: string;
  group: ToolGroupId;
  id: string;
  name: string;
  requiredConnection?: ProviderId;
}

export const deepFreeze = <T>(value: T): T => {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
  }

  return value;
};

export const noConfigSchema = z.object({}).strict();

export type NoConfigShape = (typeof noConfigSchema)["shape"];

export const permissions = ["allow", "ask", "deny"] as const;

export type Permission = (typeof permissions)[number];

export const permissionConfigSchema = z.object({
  permission: z
    .enum(permissions)
    .default("allow")
    .describe(
      "allow runs without asking; ask prompts before each call; deny blocks the tool entirely.",
    ),
});

export type PermissionConfigShape = (typeof permissionConfigSchema)["shape"];
