import { describe, expect, test } from "bun:test";
import { stub } from "../../../test/stub";
import * as environments from "../../router/environment/resolve-environment";
import * as plan from "../billing/plan";
import * as access from "./access";
import { buildSandboxClaim } from "./claim";
import * as credentials from "./credentials";
import * as builds from "./environment-build/store";
import * as plugins from "./plugins";
import * as repositories from "./repositories";

const ENVIRONMENT_BUNDLE = "e".repeat(64);
const GOLDEN_BUNDLE = "g".repeat(64);

stub(environments, {
	resolveEnvironment: async () => ({
		id: "env_1",
		provider: "vercel",
		sourceKind: "fork",
		sourceRef: "env-golden",
		region: "sfo1",
		bundleSha: ENVIRONMENT_BUNDLE,
		primaryRepositoryId: null,
		config: null,
		envs: {},
	}),
});
stub(repositories, {
	workspaceRepositories: async () => [],
	installationTokenFor: async () => null,
});
stub(plugins, { creatorPlugins: async () => [] });
stub(credentials, {
	deriveSandboxCredentials: async () => ({
		networkPolicy: "allow-all",
		managedEnv: {},
		files: [],
	}),
});
stub(access, { sandboxHostSecretFor: async () => "secret" });
stub(plan, { resolveMachineSize: async () => ({ vcpus: 4 }) });
stub(builds, { goldenBundleSha: async () => GOLDEN_BUNDLE });

const row = {
	id: "ws_1",
	organizationId: "org_1",
	environmentId: "env_1",
	createdByUserId: null,
	provider: "vercel",
	baseBranch: "main",
	branch: "main",
	machineSize: null,
	goldenRef: null,
	goldenSnapshotId: null,
} as unknown as Parameters<typeof buildSandboxClaim>[0]["row"];

describe("buildSandboxClaim", () => {
	test("a workspace with a golden boots an overlay root from the golden's snapshot on the golden's bundle; any other boots as today", async () => {
		const overlay = await buildSandboxClaim({
			row: { ...row, goldenRef: "env-image-1", goldenSnapshotId: "snap_g" },
		});
		expect(overlay.claim.identity).toMatchObject({
			SUPERSET_SANDBOX_OVERLAY: "1",
			SUPERSET_BUNDLE_SHA: GOLDEN_BUNDLE,
			SUPERSET_SANDBOX_IMAGE_TAG: "env-image-1",
		});
		expect(overlay.environment).toEqual({
			sourceKind: "snapshot",
			sourceRef: "snap_g",
			region: "sfo1",
		});

		const today = await buildSandboxClaim({ row });
		expect(today.claim.identity.SUPERSET_SANDBOX_OVERLAY).toBeUndefined();
		expect(today.claim.identity.SUPERSET_BUNDLE_SHA).toBe(ENVIRONMENT_BUNDLE);
		expect(today.claim.identity.SUPERSET_SANDBOX_IMAGE_TAG).toBe("env-golden");
		expect(today.environment).toEqual({
			sourceKind: "fork",
			sourceRef: "env-golden",
			region: "sfo1",
		});
	});
});
