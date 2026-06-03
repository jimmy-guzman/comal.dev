import type { Permission } from "./tools/meta";

import { permissions } from "./tools/meta";

interface ResolvePermissionArgs {
  configured: Permission | undefined;
  depth: number;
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
 * Resolves the effective gate for a tool at load time.
 *
 * `ask` means the human approves before the tool runs. Until the run is a single
 * resumable loop (sub-agents are still opaque, so a deep `ask` can't reach the
 * human), a sub-agent's `ask` resolves to `allow`. This interim rule is removed
 * once the resumable orchestrator lands.
 */
export const resolvePermission = ({ configured, depth }: ResolvePermissionArgs): Permission => {
  const base = configured ?? "allow";

  return depth > 0 && base === "ask" ? "allow" : base;
};
