import "../../../scripts/test-preload.ts";

// The trpc modules read the API's environment at import, and the store builds a client no test connects.
process.env.SKIP_ENV_VALIDATION = "1";
process.env.DATABASE_URL ||= "postgresql://test:test@localhost:5432/test";
