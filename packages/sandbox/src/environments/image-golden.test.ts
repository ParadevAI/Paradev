import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { Sandbox } from "@vercel/sandbox";

// As in the release: the trpc modules read the API's environment at import.
process.env.SKIP_ENV_VALIDATION ??= "1";
const prune = await import(
	"@superset/trpc/lib/sandbox/environment-build/prune"
);
const store = await import(
	"@superset/trpc/lib/sandbox/environment-build/store"
);
const vercel = await import("@superset/trpc/lib/sandbox/vercel");
const image = await import("./environment-image");
const { createImageGolden, releaseImageGolden } = await import(
	"./image-golden"
);

const credentials = { token: "t", teamId: "team", projectId: "prj" };
const notReady = () => new Error("409 image_not_ready");

let creates: number;
let createAnswers: Array<Error | null>;
let calls: string[];
let spies: Array<{ mockRestore: () => void }>;

beforeEach(() => {
	creates = 0;
	createAnswers = [];
	calls = [];
	spies = [
		spyOn(Sandbox, "create").mockImplementation((async () => {
			creates++;
			const answer = createAnswers.shift();
			if (answer) throw answer;
			return { stop: async () => {} };
		}) as never),
		spyOn(vercel, "waitForStopSnapshot").mockResolvedValue("snap_1"),
		spyOn(vercel, "deleteSandbox").mockImplementation(async (name) => {
			calls.push(`delete ${name}`);
		}),
		spyOn(store, "startImageBuild").mockResolvedValue("build-1"),
		spyOn(store, "succeedImageBuild").mockImplementation(
			async (_id, golden) => {
				calls.push(`succeed ${golden.imageDigest} ${golden.goldenSnapshotId}`);
			},
		),
		spyOn(store, "failBuild").mockImplementation(async (_id, error) => {
			calls.push(`fail ${error}`);
		}),
		spyOn(prune, "pruneGoldens").mockImplementation(
			async (environment, _label, fromImage) => {
				calls.push(`prune ${environment.sourceRef} ${fromImage}`);
			},
		),
		spyOn(image, "buildEnvironmentImage").mockResolvedValue("sha256:env"),
	];
});

afterEach(() => {
	for (const spy of spies) spy.mockRestore();
});

const release = () =>
	releaseImageGolden({
		environmentId: "env",
		organizationId: "org",
		repositoryId: "repo",
		commitSha: "a".repeat(40),
		checkout: "/checkout",
		baseTag: "latest",
		tag: "environment-x",
		cacheTag: "cache",
		golden: "env-image-x",
		credentials,
		log: () => {},
	});

describe("createImageGolden", () => {
	test("waits while the registry is still preparing the image", async () => {
		createAnswers = [notReady(), notReady(), null];
		const slept: number[] = [];
		expect(
			await createImageGolden({
				name: "env-image-x",
				image: "img@sha256:env",
				credentials,
				sleep: async (ms) => {
					slept.push(ms);
				},
			}),
		).toBe("snap_1");
		expect(creates).toBe(3);
		expect(slept).toHaveLength(2);
	});
});

describe("releaseImageGolden", () => {
	test("records the image digest and the snapshot, then keeps three image goldens", async () => {
		await release();
		expect(calls).toEqual([
			"succeed sha256:env snap_1",
			"prune env-image-x true",
		]);
	});

	test("a failed build is recorded and its golden box deleted", async () => {
		spies.push(
			spyOn(image, "buildEnvironmentImage").mockRejectedValue(
				new Error("over the registry's limits: layer 3 is 2.10 GB"),
			),
		);
		await expect(release()).rejects.toThrow("layer 3");
		expect(calls[0]).toContain("fail Error: over the registry's limits");
		expect(calls[1]).toStartWith("delete env-image-");
		expect(calls).toHaveLength(2);
	});
});
