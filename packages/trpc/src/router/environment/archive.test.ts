import { beforeEach, describe, expect, test } from "bun:test";
import { db } from "@superset/db/client";
import { stub } from "../../../test/stub";
import * as sandbox from "../../lib/sandbox";
import { archiveEnvironment } from "./archive";

let calls: string[];
let failDelete: Error | null;

stub(db.query.environments, {
	findFirst: async () => ({ sourceKind: "fork", sourceRef: "env-golden" }),
});
stub(db, {
	update: () => ({
		set: () => ({
			where: () => ({
				returning: async () => {
					calls.push("archived");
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
	},
});

describe("archiveEnvironment", () => {
	beforeEach(() => {
		calls = [];
		failDelete = null;
	});

	test("a golden that fails to delete leaves the environment unarchived for a retry", async () => {
		failDelete = new Error("vercel down");

		await expect(archiveEnvironment("env-1")).rejects.toThrow("vercel down");
		expect(calls).toEqual([]);
	});
});
