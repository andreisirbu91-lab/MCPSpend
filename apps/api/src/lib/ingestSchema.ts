import { z } from 'zod'

// What POST /api/ingest accepts. Every installed proxy, old versions included,
// sends this shape, so a change here can silently drop calls for every user.
// ingestSchema.test.ts pins it down.
export const singleCallSchema = z.object({
  projectId: z.string().optional(), // optional — if API key is project-scoped, projectId is inferred
  sessionId: z.string().optional(),
  serverName: z.string().max(100),
  toolName: z.string().max(100),
  model: z.string().max(100).default('claude-sonnet-4-6'),
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  latencyMs: z.number().int().nonnegative().optional(),
  success: z.boolean().default(true),
  errorCode: z.string().optional(),
  calledAt: z.string().datetime().optional(),
  // Free-form end-customer identifier (e.g. "customer-acme", "team-platform").
  // Optional. Lets resellers / agencies / SaaS-on-MCP attribute calls to their
  // own end-customer. Truncated to 80 chars defensively.
  customerLabel: z.string().max(80).optional(),
})

export const MAX_BATCH = 500

export const batchSchema = z.array(singleCallSchema).max(MAX_BATCH)
