import { z } from "zod";

const envSchema = z.object({
	/** Axiom's OTLP origin; logs go to `<origin>/v1/logs`. */
	AXIOM_OTLP_URL: z.string().url(),
	AXIOM_LOGS_DATASET: z.string().min(1),
	/** Ingest-only, and held here so no box carries it. */
	AXIOM_INGEST_TOKEN: z.string().min(1),
	SAZABI_OTLP_URL: z.string().url(),
	/** Shared with the API and the gate; each box's host secret is derived from it. */
	SANDBOX_GATE_SECRET: z.string().min(32),
});

export type LogIntakeEnv = z.infer<typeof envSchema> & {
	WORKSPACE_LIMIT: RateLimit;
};

const validated = new WeakSet<object>();

export function assertEnv(env: LogIntakeEnv): void {
	if (validated.has(env)) return;
	envSchema.parse(env);
	validated.add(env);
}
