import { describe, test, expect, beforeEach } from "bun:test";
import { ResourceGovernor, ResourceType, ResourcePolicy } from "../src/index";

describe("ResourceGovernor", () => {
  let governor: ResourceGovernor;

  beforeEach(() => {
    governor = new ResourceGovernor();
  });

  test("should register and assign policies", () => {
    const policy: ResourcePolicy = {
      id: "test-policy",
      name: "Test Policy",
      limits: {
        [ResourceType.TOKENS]: { max: 100, period: "total" }
      },
      allowedDomains: [],
      restrictedTools: [],
      priority: 1
    };

    governor.registerPolicy(policy);
    governor.assignPolicy("agent-1", "test-policy");

    const assigned = governor.getPolicy("agent-1");
    expect(assigned?.id).toBe("test-policy");
  });

  test("should record and retrieve usage", () => {
    governor.recordUsage({
      agentId: "agent-1",
      resourceType: ResourceType.TOKENS,
      amount: 50,
      timestamp: Date.now()
    });

    const usage = governor.getUsage("agent-1", ResourceType.TOKENS);
    expect(usage).toBe(50);
  });

  test("should enforce compliance limits", () => {
    const policy: ResourcePolicy = {
      id: "limit-policy",
      name: "Limit Policy",
      limits: {
        [ResourceType.API_CALLS]: { max: 10, period: "total" }
      },
      allowedDomains: [],
      restrictedTools: [],
      priority: 1
    };

    governor.registerPolicy(policy);
    governor.assignPolicy("agent-2", "limit-policy");

    // First 5 calls allowed
    governor.recordUsage({
      agentId: "agent-2",
      resourceType: ResourceType.API_CALLS,
      amount: 5,
      timestamp: Date.now()
    });

    let status = governor.checkCompliance("agent-2", ResourceType.API_CALLS, 3);
    expect(status.allowed).toBe(true);

    // Recording another 3
    governor.recordUsage({
      agentId: "agent-2",
      resourceType: ResourceType.API_CALLS,
      amount: 3,
      timestamp: Date.now()
    });

    // Next 5 calls denied (8 + 5 = 13 > 10)
    status = governor.checkCompliance("agent-2", ResourceType.API_CALLS, 5);
    expect(status.allowed).toBe(false);
    expect(status.reason).toContain("Limit exceeded");
  });

  test("should calculate quota status", () => {
    const policy: ResourcePolicy = {
      id: "quota-policy",
      name: "Quota Policy",
      limits: {
        [ResourceType.TOKENS]: { max: 1000, period: "total" }
      },
      allowedDomains: [],
      restrictedTools: [],
      priority: 1
    };

    governor.registerPolicy(policy);
    governor.assignPolicy("agent-3", "quota-policy");
    governor.recordUsage({
      agentId: "agent-3",
      resourceType: ResourceType.TOKENS,
      amount: 250,
      timestamp: Date.now()
    });

    const status = governor.getQuotaStatus("agent-3", ResourceType.TOKENS);
    expect(status).toBeDefined();
    expect(status?.consumed).toBe(250);
    expect(status?.remaining).toBe(750);
    expect(status?.percentUsed).toBe(25);
    expect(status?.isExceeded).toBe(false);
  });

  test("should handle time-based periods", async () => {
    const policy: ResourcePolicy = {
      id: "hourly-policy",
      name: "Hourly Policy",
      limits: {
        [ResourceType.API_CALLS]: { max: 5, period: "hourly" }
      },
      allowedDomains: [],
      restrictedTools: [],
      priority: 1
    };

    governor.registerPolicy(policy);
    governor.assignPolicy("agent-4", "hourly-policy");

    // Usage from 2 hours ago (should not count)
    governor.recordUsage({
      agentId: "agent-4",
      resourceType: ResourceType.API_CALLS,
      amount: 10,
      timestamp: Date.now() - (2 * 3600 * 1000)
    });

    const status = governor.checkCompliance("agent-4", ResourceType.API_CALLS, 1);
    expect(status.allowed).toBe(true);

    // Current usage
    governor.recordUsage({
      agentId: "agent-4",
      resourceType: ResourceType.API_CALLS,
      amount: 5,
      timestamp: Date.now()
    });

    const nextStatus = governor.checkCompliance("agent-4", ResourceType.API_CALLS, 1);
    expect(nextStatus.allowed).toBe(false);
  });
});
