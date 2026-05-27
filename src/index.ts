#!/usr/bin/env bun
/**
 * Agent Resource Governor
 * Policy-based resource management for multi-agent systems.
 * 
 * Built by Retsumdk
 */

import { Command } from "commander";
import { existsSync, readFileSync, writeFileSync } from "fs";
import { join } from "path";

// --- Types & Interfaces ---

export enum ResourceType {
  TOKENS = "TOKENS",
  COMPUTE_MS = "COMPUTE_MS",
  DATA_BYTES = "DATA_BYTES",
  API_CALLS = "API_CALLS",
  STORAGE_MB = "STORAGE_MB"
}

export interface UsageLimit {
  max: number;
  period: "hourly" | "daily" | "weekly" | "monthly" | "total";
}

export interface ResourcePolicy {
  id: string;
  name: string;
  limits: Partial<Record<ResourceType, UsageLimit>>;
  allowedDomains: string[];
  restrictedTools: string[];
  priority: number;
}

export interface UsageRecord {
  agentId: string;
  resourceType: ResourceType;
  amount: number;
  timestamp: number;
  metadata?: Record<string, any>;
}

export interface AgentQuotaStatus {
  agentId: string;
  resourceType: ResourceType;
  consumed: number;
  limit: number;
  remaining: number;
  percentUsed: number;
  isExceeded: boolean;
}

// --- Core Logic ---

export class ResourceGovernor {
  private policies: Map<string, ResourcePolicy> = new Map();
  private usage: UsageRecord[] = [];
  private agentPolicies: Map<string, string> = new Map(); // agentId -> policyId
  private storagePath: string | null = null;

  constructor(storagePath?: string) {
    if (storagePath) {
      this.storagePath = storagePath;
      this.load();
    }
  }

  // Policy Management
  registerPolicy(policy: ResourcePolicy): void {
    this.policies.set(policy.id, policy);
  }

  assignPolicy(agentId: string, policyId: string): void {
    if (!this.policies.has(policyId)) {
      throw new Error(`Policy ${policyId} not found`);
    }
    this.agentPolicies.set(agentId, policyId);
  }

  getPolicy(agentId: string): ResourcePolicy | null {
    const policyId = this.agentPolicies.get(agentId);
    return policyId ? this.policies.get(policyId) || null : null;
  }

  // Usage Tracking
  recordUsage(record: UsageRecord): void {
    const policy = this.getPolicy(record.agentId);
    if (!policy) {
      console.warn(`[Governor] Warning: Recording usage for agent ${record.agentId} without policy`);
    }
    this.usage.push(record);
    this.save();
  }

  getUsage(agentId: string, resourceType: ResourceType, since: number = 0): number {
    return this.usage
      .filter(r => r.agentId === agentId && r.resourceType === resourceType && r.timestamp >= since)
      .reduce((acc, r) => acc + r.amount, 0);
  }

  // Compliance Checking
  checkCompliance(agentId: string, resourceType: ResourceType, requestedAmount: number = 0): { allowed: boolean; reason?: string } {
    const policy = this.getPolicy(agentId);
    if (!policy) return { allowed: true }; // No policy, no restriction

    const limit = policy.limits[resourceType];
    if (!limit) return { allowed: true };

    const since = this.getPeriodStartTime(limit.period);
    const consumed = this.getUsage(agentId, resourceType, since);

    if (consumed + requestedAmount > limit.max) {
      return {
        allowed: false,
        reason: `Limit exceeded for ${resourceType}. Consumed: ${consumed}, Limit: ${limit.max}, Requested: ${requestedAmount}`
      };
    }

    return { allowed: true };
  }

  getQuotaStatus(agentId: string, resourceType: ResourceType): AgentQuotaStatus | null {
    const policy = this.getPolicy(agentId);
    if (!policy) return null;

    const limit = policy.limits[resourceType];
    if (!limit) return null;

    const since = this.getPeriodStartTime(limit.period);
    const consumed = this.getUsage(agentId, resourceType, since);
    
    return {
      agentId,
      resourceType,
      consumed,
      limit: limit.max,
      remaining: Math.max(0, limit.max - consumed),
      percentUsed: (consumed / limit.max) * 100,
      isExceeded: consumed >= limit.max
    };
  }

  // Utility
  private getPeriodStartTime(period: UsageLimit["period"]): number {
    const now = Date.now();
    switch (period) {
      case "hourly": return now - 3600000;
      case "daily": return now - 86400000;
      case "weekly": return now - 604800000;
      case "monthly": return now - 2592000000;
      case "total": return 0;
      default: return 0;
    }
  }

  private save(): void {
    if (!this.storagePath) return;
    const data = {
      policies: Array.from(this.policies.entries()),
      usage: this.usage,
      agentPolicies: Array.from(this.agentPolicies.entries())
    };
    try {
      writeFileSync(this.storagePath, JSON.stringify(data, null, 2));
    } catch (err) {
      console.error(`[Governor] Failed to save state: ${err}`);
    }
  }

  private load(): void {
    if (!this.storagePath || !existsSync(this.storagePath)) return;
    try {
      const data = JSON.parse(readFileSync(this.storagePath, "utf-8"));
      this.policies = new Map(data.policies);
      this.usage = data.usage;
      this.agentPolicies = new Map(data.agentPolicies);
    } catch (err) {
      console.error(`[Governor] Failed to load state: ${err}`);
    }
  }

  // Reports
  generateReport(): string {
    let report = "--- Agent Resource Usage Report ---\n";
    const agents = Array.from(new Set(this.usage.map(u => u.agentId)));
    
    for (const agentId of agents) {
      report += `\nAgent: ${agentId}\n`;
      const policy = this.getPolicy(agentId);
      report += `Policy: ${policy?.name || "None"}\n`;
      
      const types = Object.values(ResourceType);
      for (const type of types) {
        const consumed = this.getUsage(agentId, type);
        if (consumed > 0) {
          const limit = policy?.limits[type];
          const limitStr = limit ? `/ ${limit.max} (${limit.period})` : "(No limit)";
          report += `  - ${type}: ${consumed} ${limitStr}\n`;
        }
      }
    }
    return report;
  }
}

// --- CLI Implementation ---

if (import.meta.main) {
  const governor = new ResourceGovernor(join(process.cwd(), "governor-state.json"));

  const program = new Command();
  program
    .name("agent-resource-governor")
    .description("Policy-based resource management for multi-agent systems")
    .version("1.0.0");

  program
    .command("report")
    .description("Generate usage report")
    .action(() => {
      console.log(governor.generateReport());
    });

  program
    .command("check")
    .description("Check if agent can consume resource")
    .argument("<agentId>", "Agent ID")
    .argument("<resourceType>", "Resource Type (TOKENS, COMPUTE_MS, DATA_BYTES, API_CALLS, STORAGE_MB)")
    .argument("<amount>", "Requested amount", parseFloat)
    .action((agentId, resourceType, amount) => {
      const type = resourceType.toUpperCase() as ResourceType;
      const status = governor.checkCompliance(agentId, type, amount);
      if (status.allowed) {
        console.log(`✅ Allowed: Agent ${agentId} can consume ${amount} ${type}`);
      } else {
        console.log(`❌ Denied: ${status.reason}`);
      }
    });

  program
    .command("record")
    .description("Record resource usage")
    .argument("<agentId>", "Agent ID")
    .argument("<resourceType>", "Resource Type")
    .argument("<amount>", "Amount", parseFloat)
    .action((agentId, resourceType, amount) => {
      const type = resourceType.toUpperCase() as ResourceType;
      governor.recordUsage({
        agentId,
        resourceType: type,
        amount,
        timestamp: Date.now()
      });
      console.log(`✓ Recorded ${amount} ${type} for ${agentId}`);
    });

  program
    .command("setup-demo")
    .description("Set up a demo policy and agent")
    .action(() => {
      const demoPolicy: ResourcePolicy = {
        id: "standard-limit",
        name: "Standard Usage Policy",
        limits: {
          [ResourceType.TOKENS]: { max: 10000, period: "daily" },
          [ResourceType.API_CALLS]: { max: 100, period: "hourly" },
          [ResourceType.DATA_BYTES]: { max: 1024 * 1024 * 10, period: "daily" } // 10MB
        },
        allowedDomains: ["github.com", "api.openai.com"],
        restrictedTools: ["delete_file", "run_bash"],
        priority: 1
      };
      
      governor.registerPolicy(demoPolicy);
      governor.assignPolicy("agent-001", "standard-limit");
      
      console.log("✓ Demo policy 'standard-limit' registered and assigned to 'agent-001'");
      console.log("  Limits: 10k Tokens/day, 100 API calls/hour, 10MB Data/day");
    });

  program.parse(process.argv);
}
