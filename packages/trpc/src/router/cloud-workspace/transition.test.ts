import { describe, expect, test } from "bun:test";
import { db } from "@superset/db/client";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { stub } from "../../../test/stub";
import { transitionCloudWorkspace } from "./transition";

const written: Record<string, unknown>[] = [];
const wheres: SQL[] = [];
stub(db, {
	update: () => ({
		set: (values: Record<string, unknown>) => {
			written.push(values);
			return {
				where: (where: SQL) => {
					wheres.push(where);
					return { returning: async () => [{ id: "ws_1" }] };
				},
			};
		},
	}),
});

describe("transitionCloudWorkspace", () => {
	test("an archived row keeps why it failed; a row live again drops it", async () => {
		written.length = 0;
		await transitionCloudWorkspace({
			id: "ws_1",
			from: ["failed"],
			to: "archived",
		});
		await transitionCloudWorkspace({
			id: "ws_1",
			from: ["archived"],
			to: "asleep",
			set: { deletedAt: null },
		});
		expect(written).toEqual([
			{ status: "archived" },
			{
				failureReason: null,
				failedAt: null,
				deletedAt: null,
				status: "asleep",
			},
		]);
	});

	test("a guarded archive writes only a row in one of those statuses that still names that box", async () => {
		wheres.length = 0;
		await transitionCloudWorkspace({
			id: "ws_1",
			from: ["asleep", "failed"],
			box: "sbx_checked",
			to: "archived",
		});
		const { sql, params } = new PgDialect().sqlToQuery(wheres[0] as SQL);
		expect(sql).toContain('"status" in ($2, $3)');
		expect(sql).toContain('"provider_sandbox_id" = $4');
		expect(params).toEqual(["ws_1", "asleep", "failed", "sbx_checked"]);
	});
});
