import { expect, test } from "bun:test";
import { PGlite } from "@electric-sql/pglite";
import { db } from "@superset/db/client";
import { drizzle } from "drizzle-orm/pglite";
import * as workflowApi from "workflow/api";
import { stub } from "../../../../test/stub";
import { deleteStaleBuildBoxes, startBuildWorkflow } from "./start";

const pg = new PGlite();
const local = drizzle({ client: pg, casing: "snake_case" });
stub(db, { update: local.update.bind(local) });
stub(workflowApi, { start: async () => ({ runId: "wrun_1" }) });

test("a stale build's boxes are all deleted, its template box too, past one that fails", async () => {
	const deleted: string[] = [];
	await deleteStaleBuildBoxes(["aaa"], async (name) => {
		deleted.push(name);
		if (name === "envb-aaa") throw new Error("busy");
	});
	expect(deleted).toEqual(["envb-aaa", "envb-aaa-fresh", "envb-aaa-tpl"]);
});

test("a started build stores the id of its workflow run", async () => {
	await pg.exec(`
		CREATE TABLE environment_builds (id text, workflow_run_id text);
		INSERT INTO environment_builds VALUES ('b1', NULL);
	`);
	await startBuildWorkflow({ id: "b1", environmentId: "env" });
	const { rows } = await pg.query(
		"SELECT workflow_run_id FROM environment_builds",
	);
	expect(rows).toEqual([{ workflow_run_id: "wrun_1" }]);
});
