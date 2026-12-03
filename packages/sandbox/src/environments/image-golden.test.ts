import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { Sandbox } from "@vercel/sandbox";

// As in the release: the trpc modules read the API's environment at import,
// and the store opens a database client the stubs never use.
process.env.SKIP_ENV_VALIDATION ??= "1";
process.env.DATABASE_URL ??= "postgresql://test:test@localhost/test";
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
const claim = {
	identity: {},
	hostSecret: "s",
	managedEnv: {},
	networkPolicy: "allow-all",
	vcpus: 8,
} as never;
const preparing = () =>
	new Error("Status code 409 is not ok: Image is not ready.");

let provisions: number;
let provisionAnswers: Array<Error | null>;
let calls: string[];
let spies: Array<{ mockRestore: () => void }>;

beforeEach(() => {
	provisions = 0;
	provisionAnswers = [];
	calls = [];
	spies = [
		spyOn(vercel, "provisionSandbox").mockImplementation((async () => {
			provisions++;
			const answer = provisionAnswers.shift();
			if (answer) throw answer;
		}) as never),
		spyOn(vercel, "wakeSandbox").mockResolvedValue(undefined as never),
		spyOn(vercel, "stripWorkspaceIdentity").mockImplementation(async () => {
			calls.push("strip");
		}),
		spyOn(vercel, "stopAndSnapshot").mockImplementation(async () => {
			calls.push("stop");
			return { sessionId: null };
		}),
		spyOn(Sandbox, "get").mockResolvedValue({
			runCommand: async () => ({ exitCode: 0 }),
			currentSnapshotId: "snap_1",
		} as never),
		spyOn(vercel, "deleteSandbox").mockImplementation(async (name) => {
			calls.push(`delete ${name}`);
			return true;
		}),
		spyOn(store, "startImageBuild").mockResolvedValue("build-1"),
		spyOn(store, "succeedImageBuild").mockImplementation(
			async (_id, golden) => {
				calls.push(
					`succeed ${golden.imageDigest} ${golden.goldenSnapshotId} ${golden.bundleSha}`,
				);
			},
		),
		spyOn(store, "failBuild").mockImplementation(async (_id, error) => {
			calls.push(`fail ${error}`);
		}),
		spyOn(prune, "pruneGoldens").mockImplementation(
			async (environment, fromImage) => {
				calls.push(`prune ${environment.sourceRef} ${fromImage}`);
			},
		),
		spyOn(image, "buildEnvironmentImage").mockResolvedValue("sha256:env"),
	];
});

afterEach(() => {
	for (const spy of spies) spy.mockRestore();
});

const golden = (sleep: (ms: number) => Promise<void>) =>
	createImageGolden({
		name: "env-image-x",
		image: "img@sha256:env",
		region: "sfo1",
		claim,
		credentials,
		sleep,
	});

const release = () =>
	releaseImageGolden({
		environmentId: "env",
		organizationId: "org",
		repositoryId: "repo",
		commitSha: "a".repeat(40),
		checkout: "/checkout",
		repoUrl: "https://github.com/acme/web.git",
		baseTag: "latest",
		tag: "environment-x",
		cacheTag: "cache",
		golden: "env-image-x",
		region: "sfo1",
		bundleSha: "bundle-1",
		claimFor: async () => claim,
		credentials,
		log: () => {},
	});

describe("createImageGolden", () => {
	test("waits while the registry is still preparing the image, then boots, strips and stops", async () => {
		provisionAnswers = [preparing(), preparing(), null];
		const slept: number[] = [];
		expect(
			await golden(async (ms) => {
				slept.push(ms);
			}),
		).toBe("snap_1");
		expect(provisions).toBe(3);
		expect(slept).toHaveLength(2);
		expect(calls).toEqual(["strip", "stop"]);
	});

	test("stops at once when the registry could not optimize the image", async () => {
		provisionAnswers = [
			new Error("Status code 409 is not ok: Image optimization failed."),
		];
		await expect(
			golden(async () => {
				throw new Error("must not wait");
			}),
		).rejects.toThrow("Image optimization failed");
		expect(provisions).toBe(1);
	});
});

describe("releaseImageGolden", () => {
	test("records the image digest, the snapshot and the bundle, then keeps three image goldens", async () => {
		await release();
		expect(calls.slice(-2)).toEqual([
			"succeed sha256:env snap_1 bundle-1",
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
		expect(calls[1]).toStartWith("delete env-image-x");
		expect(calls).toHaveLength(2);
	});
});
