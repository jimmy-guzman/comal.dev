import type { Permission, ToolMetadata } from "./tools/meta";

import { permissions } from "./tools/meta";

type AgentMode = "ask" | "auto" | "plan";

interface ResolvePermissionArgs {
  access: ToolMetadata["access"];
  configured: Permission | undefined;
  depth: number;
  mode?: AgentMode;
}

const isPermission = (value: unknown): value is Permission => {
  return typeof value === "string" && (permissions as readonly string[]).includes(value);
};

export const configuredPermission = (config: unknown): Permission | undefined => {
  if (typeof config !== "object" || config === null || !("permission" in config)) {
    return undefined;
  }

  const { permission } = config;

  return isPermission(permission) ? permission : undefined;
};

/**
 * Resolves the effective gate for a tool at load time. The only place approval
 * precedence lives: deny wins, then mode tightens or loosens, then the
 * sub-agent rule, then the configured value.
 */
export const resolvePermission = ({
  access,
  configured,
  depth,
  mode,
}: ResolvePermissionArgs): Permission => {
  const base = configured ?? "allow";

  if (mode === "plan" && access !== "read") return "deny";

  if (base === "deny") return "deny";

  if (mode === "auto" && base === "ask") return "allow";

  // Sub-agents have no human to answer an approval prompt yet. Until ask bubbles
  // up to the top-level human, a sub-agent's ask resolves to allow.
  if (depth > 0 && base === "ask") return "allow";

  return base;
};
