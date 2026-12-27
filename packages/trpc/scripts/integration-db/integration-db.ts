const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export const testDatabaseUrl = (value: string | undefined): URL => {
	if (!value) {
		throw new Error("Set DATABASE_URL_UNPOOLED to an empty local database.");
	}
	const url = new URL(value);
	if (!LOCAL_HOSTS.has(url.hostname)) {
		throw new Error(`Refusing ${url.hostname}: only a local database is used.`);
	}
	return url;
};

const literal = (value: string) => `'${value.replaceAll("'", "''")}'`;

export const prepareSql = (url: URL, migrations: string[]): string =>
	[
		"SET client_min_messages = warning;",
		// The neon proxy hashes this password twice for each HTTP query.
		"SET scram_iterations = 1;",
		`ALTER ROLE CURRENT_USER PASSWORD ${literal(decodeURIComponent(url.password))};`,
		// The proxy creates this table only when it starts after Postgres.
		"CREATE SCHEMA IF NOT EXISTS neon_control_plane;",
		"CREATE TABLE IF NOT EXISTS neon_control_plane.endpoints (endpoint_id VARCHAR(255) PRIMARY KEY, allowed_ips VARCHAR(255));",
		...migrations.map((migration) => `BEGIN;\n${migration}\n;\nCOMMIT;`),
	].join("\n");

if (import.meta.main) {
	const url = testDatabaseUrl(process.env.DATABASE_URL_UNPOOLED);
	const drizzle = new URL("../../../db/drizzle/", import.meta.url);
	const journal: { entries: { tag: string }[] } = await Bun.file(
		new URL("meta/_journal.json", drizzle),
	).json();
	const migrations = await Promise.all(
		journal.entries.map(({ tag }) =>
			Bun.file(new URL(`${tag}.sql`, drizzle)).text(),
		),
	);
	const psql = Bun.spawn(
		["psql", "-q", "-X", "-v", "ON_ERROR_STOP=1", url.href],
		{ stdin: new Blob([prepareSql(url, migrations)]), stdout: "ignore" },
	);
	if ((await psql.exited) !== 0) process.exit(1);
	console.log(
		`Applied ${migrations.length} migrations to ${url.host}${url.pathname}`,
	);
}
