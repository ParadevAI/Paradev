import type * as schema from "@superset/db/schema";
import { subscriptions } from "@superset/db/schema";
import * as authSchema from "@superset/db/schema/auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

type AuthDatabase = PgDatabase<PgQueryResultHKT, typeof schema>;

export function createAuthDatabase(
	http: AuthDatabase,
	pool: AuthDatabase,
	runtime: "standard" | "sso",
) {
	const sso = runtime === "sso";
	return {
		database: drizzleAdapter(sso ? pool : http, {
			provider: "pg",
			usePlural: true,
			schema: { ...authSchema, subscriptions },
			// Team adds recover from a duplicate insert by reading the winning row.
			// Postgres rejects that read inside an aborted transaction.
			transaction: sso,
		}),
		// OAuth replay keys use text. SAML reservations use verifications.id (uuid).
		advanced: { database: { generateId: sso ? "uuid" : false } },
	} as const;
}
