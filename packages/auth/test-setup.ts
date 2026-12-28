import "../../scripts/test-preload.ts";

process.env.DATABASE_URL ??= "postgresql://test:test@127.0.0.1:1/test";
process.env.STRIPE_SECRET_KEY = "sk_test_placeholder";
process.env.RESEND_API_KEY ??= "re_placeholder";
process.env.NEXT_PUBLIC_POSTHOG_KEY ??= "phc_placeholder";
process.env.NEXT_PUBLIC_WEB_URL ??= "https://app.test";
process.env.NEXT_PUBLIC_MARKETING_URL ??= "https://marketing.test";
