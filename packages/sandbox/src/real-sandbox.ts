/**
 * The dispatch job: boots one real dev-project sandbox from the registry
 * image on this checkout's bundle and checks it the way a person would, then
 * stops and wakes it to check the second boot. No database: the claim is
 * built here from a throwaway identity.
 *
 *   bun run src/real-sandbox.ts            (VERCEL_SANDBOX_*, SANDBOX_GATE_SECRET, CDN_R2_*)
 *
 * Publishes the bundle first so the box can fetch it if the image is older,
 * and its agent-tools drive, which the box mounts.
 * Leaves the sandbox up for inspection on failure; deletes it on success.
 */

import { randomUUID } from "node:crypto";
import { GOLDEN_BOX_VCPUS } from "@superset/shared/billing";
import { SANDBOX_IMAGE_NAME } from "@superset/shared/constants";
import {
	LEGACY_SAZABI_OTLP_URL,
	LEGACY_SAZABI_SENTRY_DSN,
	SANDBOX_CONTRACT_VERSION,
	SANDBOX_KINDS,
	SANDBOX_PATHS,
	type SandboxIdentity,
} from "@superset/shared/sandbox/contract";
import { DEFAULT_SANDBOX_REGION } from "@superset/shared/sandbox/regions";
import { Sandbox } from "@vercel/sandbox";

process.env.SKIP_ENV_VALIDATION ??= "1";

const started = Date.now();
const log = (line: string) =>
	console.log(
		`${((Date.now() - started) / 1000).toFixed(0).padStart(4)}s ${line}`,
	);
const credentials = {
	token: process.env.VERCEL_SANDBOX_TOKEN ?? "",
	teamId: process.env.VERCEL_SANDBOX_TEAM_ID ?? "",
	projectId: process.env.VERCEL_SANDBOX_PROJECT_ID ?? "",
};
if (
	!credentials.token ||
	!credentials.teamId ||
	!credentials.projectId ||
	!process.env.SANDBOX_GATE_SECRET
) {
	console.error(
		"VERCEL_SANDBOX_TOKEN, VERCEL_SANDBOX_TEAM_ID, VERCEL_SANDBOX_PROJECT_ID and SANDBOX_GATE_SECRET are required",
	);
	process.exit(64);
}

const { buildBundle, publishBundle } = await import("./build");
const bundle = buildBundle();
await publishBundle(bundle, { dry: false });
const agentTools = await import("./agent-tools");
const drives = [
	{
		region: DEFAULT_SANDBOX_REGION,
		result: await agentTools.publishAgentToolsDrive({
			host: agentTools.vercelDriveHost(credentials),
			region: DEFAULT_SANDBOX_REGION,
			bundleSha: bundle.sha256,
			assets: bundle.assets,
		}),
	},
];
for (const line of agentTools.describeAgentToolsPublish(drives, bundle.assets))
	log(line);
const gaps = agentTools.agentToolsGaps(
	drives,
	new Set([DEFAULT_SANDBOX_REGION]),
);
if (gaps.length) {
	console.error(`agent-tools: ${gaps.join("; ")}`);
	process.exit(1);
}

const { deleteSandbox, provisionSandbox, wakeSandbox } = await import(
	"@superset/trpc/lib/sandbox/vercel"
);
const { sandboxHostSecretFor } = await import(
	"@superset/trpc/lib/sandbox/access"
);
const { checkWakeLog, probeBox } = await import("./environments/probe");

const name = `ws-real-check-${Date.now().toString(36)}`;
const workspaceId = randomUUID();
// Cut from main the way a real workspace is, so the probe's branch check
// covers the branching itself and not just that a checkout happened.
const workingBranch = `superset/real-check-${workspaceId.slice(0, 8)}`;
const identity: SandboxIdentity = {
	SUPERSET_SANDBOX_CONTRACT: String(SANDBOX_CONTRACT_VERSION) as "1",
	SUPERSET_BUNDLE_SHA: bundle.sha256,
	SUPERSET_API_URL: process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001",
	HOST_SERVICE_SAZABI_SENTRY_DSN: LEGACY_SAZABI_SENTRY_DSN,
	HOST_SERVICE_SAZABI_OTLP_URL: LEGACY_SAZABI_OTLP_URL,
	SUPERSET_SANDBOX_WORKSPACE_ID: workspaceId,
	SUPERSET_SANDBOX_ORGANIZATION_ID: randomUUID(),
	SUPERSET_SANDBOX_REPOSITORIES: JSON.stringify([
		{
			url: "https://github.com/paradevai/paradev.git",
			branch: workingBranch,
			baseBranch: "main",
			path: ".",
		},
	]),
	SUPERSET_SANDBOX_IMAGE_TAG: SANDBOX_IMAGE_NAME,
	SUPERSET_SANDBOX_PROVIDER: "vercel",
};
const hostSecret = await sandboxHostSecretFor(workspaceId);
const claim = {
	identity,
	hostSecret,
	managedEnv: { SUPERSET_REAL_CHECK: "1" },
	networkPolicy: "allow-all" as const,
	vcpus: GOLDEN_BOX_VCPUS,
};

log(
	`provisioning ${name} from ${SANDBOX_IMAGE_NAME} on bundle ${bundle.sha256.slice(0, 12)}`,
);
// A freshly pushed image sits in `Preparing` while the registry optimises
// it, and create answers 409 until then.
const deadline = Date.now() + 20 * 60_000;
for (;;) {
	try {
		await provisionSandbox({
			name,
			kind: SANDBOX_KINDS.internal,
			environment: {
				sourceKind: "image",
				sourceRef: SANDBOX_IMAGE_NAME,
				region: DEFAULT_SANDBOX_REGION,
			},
			claim,
		});
		break;
	} catch (error) {
		const notReady =
			String(error).includes("409") ||
			String(error).includes("image_not_ready");
		if (!notReady || Date.now() > deadline) throw error;
		log("image still preparing in the registry, waiting");
		await new Promise((resolve) => setTimeout(resolve, 15_000));
	}
}
const woken = await wakeSandbox({ providerSandboxId: name, claim });
if (!woken) throw new Error(`${name} did not wake`);
log(
	`host-service answered at ${woken.hostTarget} (${Date.now() - started} ms since start)`,
);
let failed = await probeBox({
	name,
	credentials,
	hostSecret,
	bundleSha: bundle.sha256,
	branch: workingBranch,
	primaryPath: ".",
	gate: process.env.SANDBOX_GATE_ORIGIN
		? { workspaceId, userId: randomUUID() }
		: null,
	log,
});
{
	const box = await Sandbox.get({ ...credentials, name });
	await box.stop();
	const wakeStarted = Date.now();
	await wakeSandbox({ providerSandboxId: name, claim });
	log(`woken again in ${Date.now() - wakeStarted} ms`);
	failed += await checkWakeLog({ name, credentials, log });
}
{
	// A fork inherits the golden's checkout with no marker, its origin the
	// same repository in another case: the wake fetches into it and keeps
	// what the golden installed.
	const box = await Sandbox.get({ ...credentials, name });
	await box.runCommand({
		cmd: "bash",
		args: [
			"-c",
			`rm -f ${SANDBOX_PATHS.checkouts}/@root && sudo -u ubuntu bash -c 'git -C ${SANDBOX_PATHS.workspace} remote set-url origin https://GitHub.com/ParadevAI/Paradev.git && mkdir -p ${SANDBOX_PATHS.workspace}/node_modules/.golden && touch ${SANDBOX_PATHS.workspace}/node_modules/.golden/kept'`,
		],
		sudo: true,
	});
	await box.stop();
	await wakeSandbox({ providerSandboxId: name, claim });
	const woken = await Sandbox.get({ ...credentials, name, resume: false });
	const result = await woken.runCommand("bash", [
		"-lc",
		`for i in $(seq 1 300); do [ -f ${SANDBOX_PATHS.run}/checkout.ready ] && break; sleep 1; done; grep -oE 'checkout\\.(fetched|cloned|skipped|[a-z.]+failed) .*' ${SANDBOX_PATHS.bootLog} | tail -1; ls ${SANDBOX_PATHS.workspace}/node_modules/.golden`,
	]);
	const text = await result.stdout();
	const ok = /^checkout\.fetched /m.test(text) && /^kept$/m.test(text);
	log(
		`${ok ? "ok  " : "FAIL"} inherited checkout of the same repository in another case: fetched, node_modules kept: ${text.trim().replace(/\n/g, " | ")}`,
	);
	if (!ok) failed++;
}
if (failed) {
	console.error(`${failed} check(s) failed; ${name} left for inspection`);
	process.exit(1);
}
await deleteSandbox(name, { madeByCaller: true });
log(`${name} deleted; all checks passed`);
process.exit(0);
