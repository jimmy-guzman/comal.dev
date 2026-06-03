import { describe, expect, it } from "vitest";

import { configuredPermission, resolvePermission } from "./permission";

describe("configuredPermission", () => {
  it("should read a valid permission from config", () => {
    expect(configuredPermission({ permission: "ask" })).toBe("ask");
  });

  it("should return undefined when no valid permission is present", () => {
    expect(configuredPermission({})).toBeUndefined();
    expect(configuredPermission(null)).toBeUndefined();
    expect(configuredPermission({ permission: "nonsense" })).toBeUndefined();
  });
});

describe("resolvePermission", () => {
  it("should honor the configured permission at the top level", () => {
    expect(resolvePermission({ configured: "allow", depth: 0 })).toBe("allow");
    expect(resolvePermission({ configured: "ask", depth: 0 })).toBe("ask");
  });

  it("should default to allow when nothing is configured", () => {
    expect(resolvePermission({ configured: undefined, depth: 0 })).toBe("allow");
  });

  it("should downgrade ask to allow one level down, where no human can be prompted yet", () => {
    expect(resolvePermission({ configured: "ask", depth: 1 })).toBe("allow");
    expect(resolvePermission({ configured: "ask", depth: 2 })).toBe("allow");
  });
});
