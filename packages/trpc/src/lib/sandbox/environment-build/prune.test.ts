import { expect, test } from "bun:test";
import { stub } from "../../../../test/stub";
import * as vercel from "../vercel";
import { pruneGoldens } from "./prune";
import * as store from "./store";

const deleted: string[] = [];
const marked: string[] = [];
stub(vercel, {
	deleteSandbox: async (name: string) => {
		deleted.push(`box ${name}`);
		return true;
	},
	deleteDrive: async (name: string) => {
		deleted.push(`drive ${name}`);
		return true;
	},
});
stub(store, {
	undeletedGoldens: async () =>
		["tpl-d", "tpl-c", "tpl-b", "tpl-a"].map((ref) => ({
			id: ref,
			goldenRef: ref,
			templateDrive: ref,
			templateOnly: true,
		})),
	markTemplateDeleted: async (id: string) => {
		marked.push(id);
	},
	markGoldenDeleted: async (id: string) => {
		marked.push(`golden ${id}`);
	},
});

test("a build saved from a drive has no golden, so retention keeps the newest template drives and deletes the rest", async () => {
	await pruneGoldens({
		id: "env",
		sourceKind: "image",
		sourceRef: "superset-sandbox",
	});
	expect(deleted).toEqual(["drive tpl-a"]);
	expect(marked).toEqual(["tpl-a"]);
});
