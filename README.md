# Agent Resource Governor

Policy-based resource management for multi-agent systems. Enforce limits on API usage, compute time, tokens, and data access autonomously.

## Overview

The **Agent Resource Governor** is a specialized infrastructure component designed for multi-agent ecosystems where autonomous agents need to be constrained by resource policies. It provides real-time tracking, compliance checking, and quota management to prevent runaway costs and resource exhaustion.

## Features

- **Multi-Resource Tracking**: Monitor TOKENS, COMPUTE_MS, DATA_BYTES, API_CALLS, and STORAGE_MB.
- **Policy Enforcement**: Define granular limits (Hourly, Daily, Monthly, or Total) per agent or group.
- **Priority-Based Allocation**: Assign higher quotas to high-priority agents.
- **Persistence**: Automatically saves usage state and policy configurations.
- **CLI & API**: Use it as a standalone tool or integrate it as a library in your agent framework.

## Installation

```bash
git clone https://github.com/Retsumdk/agent-resource-governor.git
cd agent-resource-governor
bun install
```

## Usage

### CLI

```bash
# Setup a demo policy and agent
bun src/index.ts setup-demo

# Record usage for an agent
bun src/index.ts record agent-001 TOKENS 500

# Check if an agent can consume more resources
bun src/index.ts check agent-001 TOKENS 1000

# Generate a usage report
bun src/index.ts report
```

### Library Integration

```typescript
import { ResourceGovernor, ResourceType } from "./src/index";

const governor = new ResourceGovernor("./governor-state.json");

// Register a policy
governor.registerPolicy({
  id: "standard",
  name: "Standard Tier",
  limits: {
    [ResourceType.TOKENS]: { max: 100000, period: "daily" }
  },
  allowedDomains: ["api.openai.com"],
  restrictedTools: ["run_bash"],
  priority: 1
});

// Assign to an agent
governor.assignPolicy("my-agent", "standard");

// Check compliance before taking action
const check = governor.checkCompliance("my-agent", ResourceType.TOKENS, 500);
if (check.allowed) {
  // Execute agent task...
  governor.recordUsage({
    agentId: "my-agent",
    resourceType: ResourceType.TOKENS,
    amount: 500,
    timestamp: Date.now()
  });
} else {
  console.error(`Action blocked: ${check.reason}`);
}
```

## Resource Types

| Type | Description |
|------|-------------|
| `TOKENS` | LLM prompt/completion tokens |
| `COMPUTE_MS` | Total CPU/Execution time in milliseconds |
| `DATA_BYTES` | Network bandwidth or disk I/O |
| `API_CALLS` | Number of external API requests |
| `STORAGE_MB` | Persistent storage allocation |

## Development

Run tests with Bun:

```bash
bun test
```

## License

MIT License

---

Built by [Retsumdk](https://github.com/Retsumdk)
