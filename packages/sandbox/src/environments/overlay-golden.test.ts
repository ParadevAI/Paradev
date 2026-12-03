import { describe, expect, test } from "bun:test";
import {
	type OverlayGoldenSteps,
	releaseOverlayGolden,
} from "./overlay-golden";

function release(buildImage: () => Promise<string>) {
	const calls: string[] = [];
	const steps: OverlayGoldenSteps = {
		startImageBuild: async () => "build-1",
		buildEnvironmentImage: buildImage,
		bootGolden: async () => "snap_1",
		succeedImageBuild: async (_id, golden) => {
			calls.push(
				`succeed ${golden.imageDigest} ${golden.goldenSnapshotId} ${golden.bundleSha}`,
			);
		},
		failBuild: async (_id, error) => {
			calls.push(`fail ${error}`);
		},
		deleteSandbox: async (name) => {
			calls.push(`delete ${name}`);
			return true;
		},
		pruneGoldens: async (environment, options) => {
			calls.push(`prune ${environment.sourceRef} ${JSON.stringify(options)}`);
		},
	};
	const done = releaseOverlayGolden(
		{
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
		},
		steps,
	);
	return { calls, done };
}

describe("releaseOverlayGolden", () => {
	test("records the image digest, the snapshot and the bundle, then prunes the overlay pool", async () => {
		const { calls, done } = release(async () => "sha256:env");
		await done;
		expect(calls).toEqual([
			"succeed sha256:env snap_1 bundle-1",
			'prune overlay-golden-x {"overlay":true,"deletesAllowed":true}',
		]);
	});

	test("a failed build is recorded and its golden box deleted", async () => {
		const { calls, done } = release(async () => {
			throw new Error("over the registry's limits: layer 3 is 2.10 GB");
		});
		await expect(done).rejects.toThrow("layer 3");
		expect(calls).toEqual([
			"fail Error: over the registry's limits: layer 3 is 2.10 GB",
			"delete overlay-golden-x",
		]);
	});
});
