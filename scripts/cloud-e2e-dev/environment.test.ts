import { expect, test } from "bun:test";
import { SQL } from "bun";
import { findDevEnvironment } from "./environment";

test("checks the drive the workspace boots, even when the environment pins an older release", async () => {
	const sql = new SQL("sqlite://:memory:");
	try {
		await sql`create table environments (organization_id text, name text, region text, bundle_sha text)`;
		await sql`create table sandbox_bundles (sha text, released_at integer)`;
		await sql`insert into environments values ('dev','test','sfo1','older')`;
		await sql`insert into sandbox_bundles values ('older',1),('newer',2)`;
		expect(await findDevEnvironment(sql, "dev", "test")).toEqual({
			region: "sfo1",
			bundle_sha: "newer",
		});
	} finally {
		await sql.close();
	}
});
