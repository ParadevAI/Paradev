import { beforeEach, describe, expect, test } from "bun:test";
import { db } from "@superset/db/client";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { stub } from "../../../test/stub";
import * as sandbox from "../../lib/sandbox";
import { archiveEnvironment } from "./archive";

const dialect = new PgDialect();

let calls: string[];
let failDelete: Error | null;
let row: { sourceRef: string; archivedAt: Date | null };
let afterDelete: () => void;

stub(db.query.environments, {
	findFirst: async () => ({ sourceKind: "fork", ...row }),
});
stub(db, {
	update: () => ({
		set: () => ({
			where: (condition: SQL) => ({
				returning: async () => {
					const params = dialect.sqlToQuery(condition).params;
					const guardedRef = params.find((param) => param !== "env-1");
					if (row.archivedAt) return [];
					if (guardedRef !== undefined && guardedRef !== row.sourceRef) {
						return [];
					}
					row.archivedAt = new Date();
					calls.push(`archived ${row.sourceRef}`);
					return [{ id: "env-1" }];
				},
			}),
		}),
	}),
});
stub(sandbox, {
	deleteSandbox: async (name: string) => {
		if (failDelete) throw failDelete;
		calls.push(`box.delete ${name}`);
		afterDelete();
	},
});

describe("archiveEnvironment", () => {
	beforeEach(() => {
		calls = [];
		failDelete = null;
		row = { sourceRef: "env-golden", archivedAt: null };
		afterDelete = () => {};
	});

	test("a golden that fails to delete leaves the environment unarchived for a retry", async () => {
		failDelete = new Error("vercel down");

		await expect(archiveEnvironment("env-1")).rejects.toThrow("vercel down");
		expect(calls).toEqual([]);
	});

	test("a golden swapped in by a build while the old one is deleted is deleted before the archive", async () => {
		afterDelete = () => {
			if (row.sourceRef === "env-golden") row.sourceRef = "env-golden-2";
		};

		expect(await archiveEnvironment("env-1")).toBe(true);
		expect(calls).toEqual([
			"box.delete env-golden",
			"box.delete env-golden-2",
			"archived env-golden-2",
		]);
	});
});
