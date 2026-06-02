import type { PermissionConfigShape, ToolMetadata } from "../meta";

import { deepFreeze, permissionConfigSchema } from "../meta";

export const memoryDeleteMeta = {
  access: "write",
  configSchema: permissionConfigSchema,
  defaultConfig: deepFreeze({ permission: "allow" }),
  description:
    "Delete a saved memory by id. Use when the user asks to forget a fact, or to clean up an outdated entry.",
  group: "memory",
  id: "memory-delete",
  name: "Delete memory",
} satisfies ToolMetadata<PermissionConfigShape>;
