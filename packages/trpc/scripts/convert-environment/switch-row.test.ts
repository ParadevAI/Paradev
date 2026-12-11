import { expect, test } from "bun:test";
import { PGlite } from "@electric-sql/pglite";
import { db } from "@superset/db/client";
import { cloudWorkspaces } from "@superset/db/schema";
import { eq } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/pglite";
import { stub } from "../../test/stub";
import { switchToDrive } from "./switch-row";

const pg = new PGlite();
const local = drizzle({ client: pg, casing: "snake_case" });
stub(db, { update: local.update.bind(local) });

const ID = "00000000-0000-4000-8000-000000000001";

async function failedRow() {
	const columns = getTableConfig(cloudWorkspaces)
		.columns.map(
			(column) =>
				`${column.name} ${"enumValues" in column && column.enumValues ? "text" : column.getSQLType()}`,
		)
		.join(", ");
	await pg.exec(
		`DROP TABLE IF EXISTS cloud_workspaces; CREATE TABLE cloud_workspaces (${columns});`,
	);
	await local.insert(cloudWorkspaces).values({
		id: ID,
		status: "failed",
		failureReason: "sandbox_gone",
		failedAt: new Date(),
		providerSandboxId: "ws-saved",
		version: 1,
	} as never);
	const [row] = await local
		.select()
		.from(cloudWorkspaces)
		.where(eq(cloudWorkspaces.id, ID));
	if (!row) throw new Error("no row");
	return row;
}

const next = { box: "ws-next", drive: "drive-ws-next" };

test("a failed row moves only while it still holds the failure it was planned on", async () => {
	const read = await failedRow();
	await pg.exec(`UPDATE cloud_workspaces SET failure_reason = 'create_failed'`);
	expect(await switchToDrive(read, next)).toBe(false);

	await pg.exec(`UPDATE cloud_workspaces SET failure_reason = 'sandbox_gone'`);
	expect(await switchToDrive(read, next)).toBe(true);
	const [moved] = await local.select().from(cloudWorkspaces);
	expect(moved).toMatchObject({
		status: "asleep",
		failureReason: null,
		workspaceDrive: next.drive,
	});
});
