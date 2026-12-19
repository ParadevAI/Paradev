import type { Config } from "drizzle-kit";

import { env } from "./src/env";
import { resolveMigrationConnection } from "./src/local-proxy";

// drizzle-kit builds its own driver instead of reusing client.ts, so the
// local-proxy settings never reach this process on their own. Resolve the
// connection first: on a local stack that applies them and migrates through
// the proxy, and off it the unpooled URL is used exactly as before.
const connection = resolveMigrationConnection(
	env.DATABASE_URL,
	env.DATABASE_URL_UNPOOLED,
);

export default {
	schema: "./src/schema/index.ts",
	out: "./drizzle",
	dialect: "postgresql",
	dbCredentials: { url: connection.url },
	casing: "snake_case",
} satisfies Config;
