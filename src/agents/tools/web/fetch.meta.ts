import type { PermissionConfigShape, ToolMetadata } from "../meta";

import { deepFreeze, permissionConfigSchema } from "../meta";

export const webFetchMeta = {
  access: "read",
  configSchema: permissionConfigSchema,
  defaultConfig: deepFreeze({ permission: "allow" }),
  description: "Fetches the contents of a URL and returns it as markdown, text, or HTML.",
  group: "web",
  id: "web-fetch",
  name: "Web fetch",
} satisfies ToolMetadata<PermissionConfigShape>;
