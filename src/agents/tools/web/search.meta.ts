import type { PermissionConfigShape, ToolMetadata } from "../meta";

import { deepFreeze, permissionConfigSchema } from "../meta";

export const webSearchMeta = {
  access: "read",
  configSchema: permissionConfigSchema,
  defaultConfig: deepFreeze({ permission: "allow" }),
  description: "Searches the web (via Tavily) and returns a list of titles, URLs, and snippets.",
  group: "web",
  id: "web-search",
  name: "Web search",
  requiredConnection: "tavily",
} satisfies ToolMetadata<PermissionConfigShape>;
