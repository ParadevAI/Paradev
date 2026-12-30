import "../../../scripts/test-preload.ts";

process.env.SKIP_ENV_VALIDATION = "1";
// A developer's .env names a real Redis, and dotenv keeps a value that is set.
process.env.KV_REST_API_URL = "";
process.env.KV_REST_API_TOKEN = "";
process.env.BILLING_PROVIDER = "stripe";
// Importing a module that constructs a client throws without these. None
// connects until it is used.
process.env.STRIPE_SECRET_KEY ??= "sk_test_placeholder";
process.env.AUTUMN_SECRET_KEY ??= "am_sk_test_placeholder";
process.env.RESEND_API_KEY ??= "re_placeholder";
process.env.NEXT_PUBLIC_MARKETING_URL ??= "https://superset.test";
process.env.NEXT_PUBLIC_POSTHOG_KEY ??= "phc_placeholder";
process.env.NEXT_PUBLIC_COOKIE_DOMAIN ??= ".superset.test";
process.env.NEXT_PUBLIC_API_URL ??= "https://api.superset.test";
process.env.NEXT_PUBLIC_WEB_URL ??= "https://app.superset.test";
process.env.STATIC_URL ??= "https://static.superset.test";
process.env.REALTIME_URL ??= "https://realtime.superset.test";
process.env.USERCONTENT_URL ??= "https://usercontent.superset.test";
process.env.MEDIA_URL ??= "https://media.superset.test";
process.env.USERCONTENT_TOKEN_SECRET ??=
	"test-usercontent-token-secret-placeholder-0";
process.env.R2_ENDPOINT ??= "https://r2.superset.test";
process.env.R2_ACCESS_KEY_ID ??= "r2-access-key-placeholder";
process.env.R2_SECRET_ACCESS_KEY ??= "r2-secret-access-key-placeholder";
process.env.R2_PRIVATE_BUCKET ??= "private-placeholder";
process.env.R2_PUBLIC_BUCKET ??= "public-placeholder";
process.env.DATABASE_URL ??= "postgresql://test:test@localhost:5432/test";
process.env.DATABASE_URL_UNPOOLED ??= process.env.DATABASE_URL;
process.env.BETTER_AUTH_SECRET ??= "test-better-auth-secret-placeholder-0000";
process.env.SANDBOX_GATE_SECRET ??= "test-sandbox-gate-secret-placeholder-0000";
process.env.AGENT_WORKER_SECRET ??=
	"test-agent-worker-secret-placeholder-00000";
process.env.AGENT_SESSION_SECRET ??=
	"test-agent-session-secret-placeholder-0000";
process.env.AGENT_TURN_SIGNING_SECRET ??=
	"test-agent-turn-signing-secret-placeholder-0";
