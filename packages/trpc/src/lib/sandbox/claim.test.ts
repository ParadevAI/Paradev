import { describe, expect, test } from "bun:test";
import { stub } from "../../../test/stub";
import * as currentBundle from "../../router/environment/current-bundle";
import * as resolve from "../../router/environment/resolve-environment";
import * as plan from "../billing/plan";
import * as featureFlags from "../feature-flags";
import * as access from "./access";
import { buildSandboxClaim } from "./claim";
import * as credentials from "./credentials";
import * as plugins from "./plugins";
import * as repositories from "./repositories";

stub(resolve, {
	resolveEnvironment: async () => ({
		sourceKind: "fork",
		sourceRef: "golden-env",
		bundleSha: "e".repeat(64),
		region: "sfo1",
		envs: {},
		config: null,
		primaryRepositoryId: null,
	}),
});
stub(currentBundle, { currentBundleSha: async () => "c".repeat(64) });
stub(repositories, {
	workspaceRepositories: async () => [],
	installationTokenFor: async () => null,
	toSandboxRepositories: () => [],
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
stub(featureFlags, { organizationFlagEnabled: async () => true });

const ROW = {
	id: "ws_1",
	organizationId: "org_1",
	environmentId: "env_1",
	createdByUserId: null,
	provider: "vercel",
	workspaceDrive: "drive-ws",
} as unknown as Parameters<typeof buildSandboxClaim>[0]["row"];

describe("buildSandboxClaim", () => {
	test("a row with a drive gets the drive, the layout identity and the current release together; a row without one is refused", async () => {
		const layout = await buildSandboxClaim({ row: ROW });
		expect(layout.claim.workspaceDrive).toBe("drive-ws");
		expect(layout.claim.identity).toMatchObject({
			SUPERSET_SANDBOX_OVERLAY: "1",
			SUPERSET_SANDBOX_IMAGE_TAG: "superset-hostsvc",
			SUPERSET_BUNDLE_SHA: "c".repeat(64),
		});
		expect(layout.environment).toEqual({
			sourceKind: "image",
			sourceRef: "superset-hostsvc",
			region: "sfo1",
		});

		await expect(
			buildSandboxClaim({ row: { ...ROW, workspaceDrive: null } }),
		).rejects.toThrow("cloud workspace ws_1 has no drive");
	});

	test("no claim turns on the box logs of a released host-service, whatever the organization's flags", async () => {
		const { claim } = await buildSandboxClaim({ row: ROW });
		expect(claim.identity).not.toHaveProperty("SUPERSET_SANDBOX_BOX_LOGS");
	});
});
