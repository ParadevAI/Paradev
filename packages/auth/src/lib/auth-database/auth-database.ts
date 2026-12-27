import type { dbWs } from "@superset/db/client";
import type * as schema from "@superset/db/schema";
import { subscriptions } from "@superset/db/schema";
import * as authSchema from "@superset/db/schema/auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

export function createAuthDatabase(
	db: PgDatabase<PgQueryResultHKT, typeof schema>,
	pool: Pick<typeof dbWs, "transaction">,
	runtime: "standard" | "sso",
) {
	// Neon HTTP cannot run interactive transactions. Keep ordinary queries off the pool
	// since membership hooks can already hold a pooled connection.
	const client = Object.create(db, {
		transaction: { value: pool.transaction.bind(pool) },
	});

	return {
		database: drizzleAdapter(client, {
			provider: "pg",
			usePlural: true,
			schema: { ...authSchema, subscriptions },
			transaction: true,
		}),
		// Better Auth derives replay keys from this setting. OAuth assertions use
		// existing text keys, while SAML assertions go into verifications.id (uuid).
		advanced: { database: { generateId: runtime === "sso" ? "uuid" : false } },
	} as const;
}
