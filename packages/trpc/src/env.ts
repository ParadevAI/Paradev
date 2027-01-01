import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";

export const env = createEnv({
	server: {
		BROWSER_API_URL: z.string().url().optional(),
		NODE_ENV: z
			.enum(["development", "production", "test"])
			.default("development"),
		// Cloudflare: R2 holds page bytes, chat attachments, avatars and
		// organization logos, and the usercontent origin serves them. Required,
		// so a deployment missing one fails at boot rather than at the first
		// upload — `.env.local.example` carries fake values that boot fine.
		CLOUDFLARE_ACCOUNT_ID: z.string().min(1),
		R2_ACCESS_KEY_ID: z.string().min(1),
		R2_SECRET_ACCESS_KEY: z.string().min(1),
		R2_PRIVATE_BUCKET: z.string().min(1),
		// Avatars and organization logos: world-readable by design, served
		// straight from the bucket's custom domain with no ticket. Required,
		// unlike the private bucket above: every avatar upload needs it, so a
		// deployment missing it should fail at boot rather than at the first
		// upload.
		R2_PUBLIC_BUCKET: z.string().min(1),
		// Set explicitly rather than derived from the account id: a
		// jurisdiction-restricted bucket carries a region label the derived
		// form would miss, and pointing this at localhost is how the storage
		// path is exercised against an S3-compatible emulator in tests/dev.
		R2_ENDPOINT: z.string().url(),
		USERCONTENT_URL: z.string().url(),
		// The usercontent Worker's media host (`/files/<id>` with a ticket).
		// Its own env names the same value; the two must agree or every
		// attachment URL the API mints points somewhere the Worker won't serve.
		MEDIA_URL: z.string().url(),
		STATIC_URL: z.string().url(),
		USERCONTENT_TOKEN_SECRET: z.string().min(32),
		AGENT_WORKER_SECRET: z.string().min(32),
		AGENT_TURN_SIGNING_SECRET: z.string().min(32),
		AGENT_SESSION_SECRET: z.string().min(32),
		TEMPORAL_ADDRESS: z.string().min(1).optional(),
		TEMPORAL_NAMESPACE: z.string().min(1).default("default"),
		TEMPORAL_API_KEY: z.string().min(1).optional(),
		// Local only: on Vercel the channel router calls Jev with the deployment's OIDC token.
		VERCEL_AI_GATEWAY_KEY: z.string().min(1).optional(),
		// Optional: page thumbnails are skipped wherever this is unset.
		CLOUDFLARE_BROWSER_RENDERING_TOKEN: z.string().min(1).optional(),
		POSTHOG_API_KEY: z.string(),
		POSTHOG_API_HOST: z.string().url().default("https://us.posthog.com"),
		POSTHOG_PROJECT_ID: z.string(),
		// Development only: comma-separated PostHog flags read as on, `flag@<distinctId>` for one id.
		DEV_FEATURE_FLAGS: z.string().optional(),
		// Development, local Docker runtime only: the context size in tokens at which a function turn's session rolls over.
		DEV_ROLLOVER_TOKENS: z.coerce.number().int().positive().optional(),
		NEXT_PUBLIC_POSTHOG_KEY: z.string().min(1),
		NEXT_PUBLIC_POSTHOG_HOST: z
			.string()
			.url()
			.default("https://us.i.posthog.com"),
		QSTASH_TOKEN: z.string().min(1),
		QSTASH_CURRENT_SIGNING_KEY: z.string().min(1),
		QSTASH_NEXT_SIGNING_KEY: z.string().min(1),
		RESEND_API_KEY: z.string().min(1),
		NEXT_PUBLIC_API_URL: z.string().url(),
		NEXT_PUBLIC_WEB_URL: z.string().url(),
		KV_REST_API_URL: z.string().url().optional(),
		KV_REST_API_TOKEN: z.string().optional(),
		// Shared with apps/marketing. Its server-side leaderboard reads present
		// it to skip the per-IP anonymous limiter, which would otherwise count
		// every marketing render as one visitor (Vercel shares egress IPs).
		// Absent means every read is anonymous and rate-limited.
		LEADERBOARD_INTERNAL_TOKEN: z.string().min(1).optional(),
		// Vercel Sandbox (cloud workspace sandboxes). A token for the team's
		// `sandboxes` project, not the deploy token.
		VERCEL_SANDBOX_TOKEN: z.string().min(1),
		VERCEL_SANDBOX_TEAM_ID: z.string().min(1),
		VERCEL_SANDBOX_PROJECT_ID: z.string().min(1),
		// Set by Vercel on every deployment; unset in local dev.
		VERCEL_ENV: z.enum(["production", "preview", "development"]).optional(),
		// Shared with the gate Worker: signs the tickets clients present
		// there and derives the secret each sandbox's host-service is booted with.
		SANDBOX_GATE_SECRET: z.string().min(32),
		// Optional: only production sends cloud control lines to Axiom.
		AXIOM_INGEST_TOKEN: z.string().min(1).optional(),
		// The gate with `*` where a workspace's `<id>-<port>` label goes, e.g.
		// https://*.sandbox.supersetusercontent.com; a local wrangler dev has no `*`.
		SANDBOX_GATE_ORIGIN: z
			.string()
			.url()
			.or(z.string().regex(/^https?:\/\/\*\./)),
		// Devs run in a deployment once all three are set: the box image in the
		// sandbox project's registry, and the key pair boxes and the API trust.
		CHATS_BOX_IMAGE: z.string().min(1).optional(),
		CHATS_BOX_PRIVATE_KEY: z.string().min(1).optional(),
		CHATS_BOX_PUBLIC_KEY: z.string().min(1).optional(),
		// Where a sandbox calls this API; unset keeps NEXT_PUBLIC_API_URL. A
		// local API sets a public tunnel here, since a box cannot reach localhost.
		SANDBOX_API_URL: z.string().url().optional(),
		SENTRY_DSN_SANDBOX: z.string().optional(),
		NEXT_PUBLIC_SENTRY_ENVIRONMENT: z
			.enum(["development", "preview", "production"])
			.optional(),
		SECRETS_ENCRYPTION_KEY: z.string().optional(),
		// GitHub App credentials
		GH_APP_ID: z.string().min(1),
		GH_APP_PRIVATE_KEY: z.string().min(1),
		GH_WEBHOOK_SECRET: z.string().min(1),
		// The same App's OAuth client, for a person's own GitHub connection;
		// without them nobody can connect and workspaces use the App's token.
		GH_APP_CLIENT_ID: z.string().min(1).optional(),
		GH_APP_CLIENT_SECRET: z.string().min(1).optional(),
		SERVER_ANTHROPIC_API_KEY: z.string().min(1),
		// Optional: mobile voice mode and dictation report "not configured"
		// wherever this is unset, and everything else keeps booting. Prefixed like the
		// Anthropic key: a plain OPENAI_API_KEY never reaches a cloud box.
		SERVER_OPENAI_API_KEY: z.string().min(1).optional(),
		RELAY_URL: z.string().url().default("https://relay.superset.sh"),
		REALTIME_URL: z.string().url(),
		REALTIME_NUDGE_SECRET: z.string().min(1),
		LINEAR_CLIENT_ID: z.string().min(1),
		LINEAR_CLIENT_SECRET: z.string().min(1),
		GOOGLE_CLIENT_ID: z.string().min(1),
		GOOGLE_CLIENT_SECRET: z.string().min(1),
		// Optional: the Google connector, and so the Gmail plugin, reports "not
		// configured" wherever these are unset, and every other connector and
		// the Google sign-in above keep working.
		GOOGLE_CONNECTIONS_CLIENT_ID: z.string().min(1).optional(),
		GOOGLE_CONNECTIONS_CLIENT_SECRET: z.string().min(1).optional(),
		SENTRY_CLIENT_ID: z.string().optional(),
		SENTRY_CLIENT_SECRET: z.string().optional(),
		// Optional: the Teams integration is off wherever these are unset, and
		// every other environment keeps booting.
		MICROSOFT_CLIENT_ID: z.string().min(1).optional(),
		MICROSOFT_CLIENT_SECRET: z.string().min(1).optional(),
	},
	clientPrefix: "PUBLIC_",
	client: {},
	runtimeEnv: process.env,
	emptyStringAsUndefined: true,
	skipValidation: !!process.env.SKIP_ENV_VALIDATION,
});
