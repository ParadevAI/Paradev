import path from "node:path";
import { SQL } from "bun";
import { drizzle } from "drizzle-orm/bun-sql";
import { migrate } from "drizzle-orm/bun-sql/migrator";
import { env } from "./env";

/**
 * Applies packages/db/drizzle to the local Postgres container over a direct
 * connection. drizzle-kit migrate cannot: the only Postgres driver it finds
 * here is @neondatabase/serverless, which speaks websockets, not the Postgres
 * protocol.
 *
 * Usage: bun run packages/db/src/migrate-local.ts
 */
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

async function migrateLocal(): Promise<void> {
	const url = env.DATABASE_URL_UNPOOLED;
	if (!url) throw new Error("DATABASE_URL_UNPOOLED is not set");
	const { hostname, pathname } = new URL(url);
	if (!LOCAL_HOSTS.has(hostname)) {
		throw new Error(
			`Refusing to migrate ${hostname}: this script is for the local Postgres container only`,
		);
	}
	// Bun's SQL prefers PGDATABASE over the database in the URL.
	const client = new SQL(url, {
		max: 1,
		database: decodeURIComponent(pathname.slice(1)),
	});
	try {
		await migrate(drizzle({ client }), {
			migrationsFolder: path.resolve(import.meta.dir, "../drizzle"),
		});
	} finally {
		await client.close();
	}
	console.log("Migrations applied");
}

migrateLocal().catch((error) => {
	console.error(error);
	process.exit(1);
});
