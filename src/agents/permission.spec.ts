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
    expect(resolvePermission({ access: "read", configured: "allow", depth: 0 })).toBe("allow");
    expect(resolvePermission({ access: "read", configured: "ask", depth: 0 })).toBe("ask");
    expect(resolvePermission({ access: "write", configured: "deny", depth: 0 })).toBe("deny");
  });

  it("should default to allow when nothing is configured", () => {
    expect(resolvePermission({ access: "read", configured: undefined, depth: 0 })).toBe("allow");
  });

  it("should gate a sub-agent delegation with ask at the top level", () => {
    expect(resolvePermission({ access: "write", configured: "ask", depth: 0 })).toBe("ask");
  });

  it("should downgrade ask to allow one level down, where no human can be prompted", () => {
    expect(resolvePermission({ access: "read", configured: "ask", depth: 1 })).toBe("allow");
    expect(resolvePermission({ access: "write", configured: "ask", depth: 1 })).toBe("allow");
  });

  it("should still deny a configured deny one level down", () => {
    expect(resolvePermission({ access: "write", configured: "deny", depth: 1 })).toBe("deny");
  });

  it("should deny anything that is not read-only in plan mode", () => {
    expect(
      resolvePermission({ access: "write", configured: "allow", depth: 0, mode: "plan" }),
    ).toBe("deny");
    expect(
      resolvePermission({ access: "read-write", configured: "allow", depth: 0, mode: "plan" }),
    ).toBe("deny");
    expect(resolvePermission({ access: "read", configured: "ask", depth: 0, mode: "plan" })).toBe(
      "ask",
    );
  });

  it("should downgrade ask to allow in auto mode", () => {
    expect(resolvePermission({ access: "read", configured: "ask", depth: 0, mode: "auto" })).toBe(
      "allow",
    );
  });
});
