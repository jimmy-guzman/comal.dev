import type { PermissionConfigShape, ToolMetadata } from "../meta";

import { deepFreeze, permissionConfigSchema } from "../meta";

export const memorySaveMeta = {
  access: "write",
  configSchema: permissionConfigSchema,
  defaultConfig: deepFreeze({ permission: "allow" }),
  description:
    "Save a durable fact about the user (preferences, identity, context) that should survive across conversations. Use for stable facts, not turn-by-turn details. Saved memories become searchable on the next turn after embedding.",
  group: "memory",
  id: "memory-save",
  name: "Save memory",
} satisfies ToolMetadata<PermissionConfigShape>;
