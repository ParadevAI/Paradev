import { expect, test } from "bun:test";
import { db } from "@superset/db/client";
import { stub } from "../../../test/stub";
import * as sandbox from "../../lib/sandbox";
import { archiveEnvironment } from "./archive";

let archived = false;
const deleted: string[] = [];
stub(db, {
	update: () => ({
		set: () => ({
			where: () => ({
				returning: async () => {
					if (archived) return [];
					archived = true;
					return [{ id: "env-1" }];
				},
			}),
		}),
	}),
});
stub(sandbox, {
	deleteSandbox: async (name: string) => {
		deleted.push(name);
	},
});

test("archiving an environment only sets a status: it deletes no golden, and a second archive does nothing", async () => {
	expect(await archiveEnvironment("env-1")).toBe(true);
	expect(await archiveEnvironment("env-1")).toBe(false);
	expect(deleted).toEqual([]);
});
