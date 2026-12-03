import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import * as prune from "@superset/trpc/lib/sandbox/environment-build/prune";
import * as store from "@superset/trpc/lib/sandbox/environment-build/store";
import * as vercel from "@superset/trpc/lib/sandbox/vercel";
import * as image from "./environment-image";
import { releaseOverlayGolden } from "./overlay-golden";

let calls: string[];
let spies: Array<{ mockRestore: () => void }>;

beforeEach(() => {
	calls = [];
	spies = [
		spyOn(vercel, "bootGolden").mockResolvedValue("snap_1"),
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
			async (environment, options) => {
				calls.push(`prune ${environment.sourceRef} ${JSON.stringify(options)}`);
			},
		),
		spyOn(image, "buildEnvironmentImage").mockResolvedValue("sha256:env"),
	];
});

afterEach(() => {
	for (const spy of spies) spy.mockRestore();
});

const release = () =>
	releaseOverlayGolden({
		environmentId: "env",
		organizationId: "org",
		repositoryId: "repo",
		commitSha: "a".repeat(40),
		checkout: "/checkout",
		repoUrl: "https://github.com/acme/web.git",
		baseTag: "latest",
		tag: "environment-x",
		cacheTag: "cache",
		golden: "overlay-golden-x",
		region: "sfo1",
		bundleSha: "bundle-1",
		claimFor: async () => ({}) as never,
		deletesAllowed: true,
		log: () => {},
	});

describe("releaseOverlayGolden", () => {
	test("records the image digest, the snapshot and the bundle, then prunes the overlay pool", async () => {
		await release();
		expect(calls).toEqual([
			"succeed sha256:env snap_1 bundle-1",
			'prune overlay-golden-x {"overlay":true,"deletesAllowed":true}',
		]);
	});

	test("a failed build is recorded and its golden box deleted", async () => {
		spies.push(
			spyOn(image, "buildEnvironmentImage").mockRejectedValue(
				new Error("over the registry's limits: layer 3 is 2.10 GB"),
			),
		);
		await expect(release()).rejects.toThrow("layer 3");
		expect(calls).toEqual([
			"fail Error: over the registry's limits: layer 3 is 2.10 GB",
			"delete overlay-golden-x",
		]);
	});
});
