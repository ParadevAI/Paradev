import { describe, expect, test } from "bun:test";
import { TRPCClientError } from "@trpc/client";
import { deleteOnHost } from "./delete-on-host";

const notFound = () =>
	new TRPCClientError("Workspace not found", {
		result: { error: { data: { code: "NOT_FOUND" } } } as never,
	});

function fakeHost(
	rows: Set<string>,
	{ reportsFound }: { reportsFound: boolean },
) {
	return {
		workspace: {
			delete: {
				mutate: async ({ id }: { id: string }) => {
					if (id === "broken") throw new Error("disk on fire");
					return {
						success: true,
						warnings: [],
						...(reportsFound ? { found: rows.has(id) } : {}),
					};
				},
			},
			get: {
				query: async ({ id }: { id: string }) => {
					if (!rows.has(id)) throw notFound();
					return { id };
				},
			},
		},
	} as never;
}

describe("deleteOnHost", () => {
	for (const reportsFound of [true, false]) {
		test(`reports each id as the host saw it (host reports found: ${reportsFound})`, async () => {
			const host = fakeHost(new Set(["5a17058b-full-id"]), { reportsFound });

			const outcomes = await deleteOnHost(host, [
				"5a17058b",
				"broken",
				"5a17058b-full-id",
			]);

			expect(outcomes).toEqual([
				{ id: "5a17058b", status: "not_found" },
				{ id: "broken", status: "failed", reason: "disk on fire" },
				{ id: "5a17058b-full-id", status: "deleted", warnings: [] },
			]);
		});
	}
});

test("requests branch deletion once per workspace in a batch", async () => {
	const host = fakeHost(new Set(["a", "b"]), { reportsFound: true });
	const results = await deleteOnHost(host, ["a", "b", "a"], true);
	expect(results.map(({ id }) => id)).toEqual(["a", "b"]);
});

test("an older host whose follow-up check fails reports the id as failed", async () => {
	const host = {
		workspace: {
			delete: { mutate: async () => ({ success: true, warnings: [] }) },
			get: {
				query: async () => {
					throw new Error("socket hang up");
				},
			},
		},
	} as never;

	expect(await deleteOnHost(host, ["5a17058b"])).toEqual([
		{ id: "5a17058b", status: "failed", reason: "socket hang up" },
	]);
});

test("forwards deleteBranch and reports what the host did with the branch", async () => {
	const sent: unknown[] = [];
	const host = (branchDeleted?: boolean) =>
		({
			workspace: {
				delete: {
					mutate: async (input: unknown) => {
						sent.push(input);
						return {
							success: true,
							found: true,
							warnings: [],
							...(branchDeleted === undefined ? {} : { branchDeleted }),
						};
					},
				},
				get: { query: async () => ({}) },
			},
		}) as never;

	expect(await deleteOnHost(host(false), ["a"])).toEqual([
		{ id: "a", status: "deleted", warnings: [] },
	]);
	expect(await deleteOnHost(host(true), ["b"], true)).toEqual([
		{ id: "b", status: "deleted", warnings: [], branchDeleted: true },
	]);
	// A host older than the flag returns no branchDeleted.
	expect(await deleteOnHost(host(), ["c"], true)).toEqual([
		{ id: "c", status: "deleted", warnings: [], branchDeleted: false },
	]);
	expect(sent).toEqual([
		{ id: "a" },
		{ id: "b", deleteBranch: true },
		{ id: "c", deleteBranch: true },
	]);
});
