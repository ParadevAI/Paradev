import { describe, expect, test } from "bun:test";
import type { ApiClient } from "../../../context";
import { waitForBuild } from "./wait-for-build";

type Build = { id: string; status: string; error?: string | null };

function fakeApi(responses: Build[][]) {
	const queue = [...responses];
	return {
		environment: {
			builds: {
				query: async () => ({
					builds: (queue.length > 1 ? queue.shift() : queue[0]) ?? [],
				}),
			},
		},
	} as unknown as ApiClient;
}

const fast = { environmentId: "env", buildId: "b", pollIntervalMs: 1 };

describe("waitForBuild", () => {
	test("returns the build once it leaves running", async () => {
		const api = fakeApi([
			[{ id: "b", status: "running" }],
			[{ id: "b", status: "succeeded" }],
		]);
		const build = await waitForBuild({ api, ...fast });
		expect(build.status).toBe("succeeded");
	});

	test("throws with the build's error when it fails", async () => {
		const api = fakeApi([[{ id: "b", status: "failed", error: "npm broke" }]]);
		await expect(waitForBuild({ api, ...fast })).rejects.toMatchObject({
			message: "Build b failed",
			hint: "npm broke",
		});
	});

	test("gives up while it is still running", async () => {
		const api = fakeApi([[{ id: "b", status: "running" }]]);
		await expect(waitForBuild({ api, ...fast, timeoutMs: 10 })).rejects.toThrow(
			"still running",
		);
	});
});
