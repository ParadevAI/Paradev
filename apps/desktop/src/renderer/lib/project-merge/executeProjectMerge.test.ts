import { expect, test } from "bun:test";
import { executeProjectMerge } from "./executeProjectMerge";

test("checks every participant before recording intent and moving references", async () => {
	const calls: string[] = [];
	const host = (name: string) => async (dryRun: boolean) => {
		calls.push(`${name}:${dryRun}`);
	};
	await executeProjectMerge({
		verifyTargets: async () => {
			calls.push("targets");
		},
		cloud: async (dryRun) => {
			calls.push(`cloud:${dryRun}`);
		},
		hosts: [host("first"), host("second")],
		beforeCommit: () => {
			calls.push("saved");
		},
	});
	expect(calls).toEqual([
		"targets",
		"cloud:true",
		"first:true",
		"second:true",
		"saved",
		"cloud:false",
		"first:false",
		"second:false",
	]);
});

test("does not start the merge if a host fails its check", async () => {
	const calls: string[] = [];
	await expect(
		executeProjectMerge({
			verifyTargets: async () => {},
			cloud: async (dryRun) => {
				calls.push(`cloud:${dryRun}`);
			},
			hosts: [
				async () => {
					throw new Error("offline");
				},
			],
			beforeCommit: () => {
				calls.push("saved");
			},
		}),
	).rejects.toThrow("offline");
	expect(calls).toEqual(["cloud:true"]);
});

test("records the merge before a host can fail during the move", async () => {
	let saved = false;
	let cloudMoved = false;
	await expect(
		executeProjectMerge({
			verifyTargets: async () => {},
			cloud: async (dryRun) => {
				if (!dryRun) cloudMoved = true;
			},
			hosts: [
				async (dryRun) => {
					if (!dryRun) throw new Error("offline");
				},
			],
			beforeCommit: () => {
				saved = true;
			},
		}),
	).rejects.toThrow("offline");
	expect(saved).toBe(true);
	expect(cloudMoved).toBe(true);
});
