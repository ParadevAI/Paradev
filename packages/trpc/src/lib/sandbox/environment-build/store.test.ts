import { expect, test } from "bun:test";
import { dbWs } from "@superset/db/client";
import { environmentBuilds } from "@superset/db/schema";
import { stub } from "../../../../test/stub";
import { succeedBuild } from "./store";

const buildWrites: Record<string, unknown>[] = [];
const chain = (table?: unknown): unknown =>
	new Proxy(() => {}, {
		get: (_, key) => {
			if (key === "then") {
				return (resolve: (rows: unknown[]) => void) => resolve([{ id: "env" }]);
			}
			if (key === "set" && table === environmentBuilds) {
				return (values: Record<string, unknown>) => {
					buildWrites.push(values);
					return chain(table);
				};
			}
			return (next?: unknown) => chain(key === "update" ? next : table);
		},
	});
stub(dbWs, { transaction: (run: (tx: unknown) => unknown) => run(chain()) });

test("succeedBuild names the sealed template drive on the build", async () => {
	await succeedBuild({
		build: { environmentId: "env", repositoryIds: [], startedAt: new Date() },
		previousSourceRef: "old",
		goldenRef: "new",
		templateDrive: "tpl-env",
	} as never);
	expect(buildWrites).toEqual([
		expect.objectContaining({ status: "succeeded", templateDrive: "tpl-env" }),
	]);
});
