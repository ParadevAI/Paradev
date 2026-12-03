/**
 * Spike only, not for main: the overlay slice's PR 1 acceptance on real boxes.
 * Every resource is named ovl-slice-* and deleted at the end, pass or fail.
 *
 *   bun run src/ovl-slice-acceptance.ts   (VERCEL_SANDBOX_*, SANDBOX_GATE_SECRET, CDN_R2_*)
 */
import { randomUUID } from "node:crypto";
import { GOLDEN_BOX_VCPUS } from "@superset/shared/billing";
import { SANDBOX_IMAGE_NAME } from "@superset/shared/constants";
import {
	SANDBOX_CONTRACT_VERSION,
	SANDBOX_PATHS,
	type SandboxIdentity,
} from "@superset/shared/sandbox/contract";
import { DEFAULT_SANDBOX_REGION } from "@superset/shared/sandbox/regions";
import { APIError, Drive, Sandbox } from "@vercel/sandbox";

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

const { buildBundle, publishBundle } = await import("./build");
const bundle = buildBundle();
await publishBundle(bundle, { dry: false });
const agentTools = await import("./agent-tools");
const published = await agentTools.publishAgentToolsDrive({
	host: agentTools.vercelDriveHost(credentials),
	region: DEFAULT_SANDBOX_REGION,
	bundleSha: bundle.sha256,
	assets: bundle.assets,
});
log(`bundle ${bundle.sha256.slice(0, 12)}, agents drive ${published.drive}`);

const lib = await import("@superset/trpc/lib/sandbox/vercel");
const { sandboxHostSecretFor } = await import(
	"@superset/trpc/lib/sandbox/access"
);

const tag = Date.now().toString(36);
const names = {
	a: `ovl-slice-a-${tag}`,
	b: `ovl-slice-b-${tag}`,
	c: `ovl-slice-c-${tag}`,
};
const driveA = `ovl-slice-drive-a-${tag}`;
const results: Array<[string, boolean, string]> = [];
const check = (what: string, ok: boolean, detail = "") => {
	results.push([what, ok, detail]);
	log(`${ok ? "PASS" : "FAIL"} ${what}${detail ? `: ${detail}` : ""}`);
};

async function claimFor(workspaceId: string) {
	const identity: SandboxIdentity = {
		SUPERSET_SANDBOX_CONTRACT: String(SANDBOX_CONTRACT_VERSION) as "1",
		SUPERSET_BUNDLE_SHA: bundle.sha256,
		SUPERSET_API_URL: "http://localhost:3001",
		SUPERSET_SANDBOX_WORKSPACE_ID: workspaceId,
		SUPERSET_SANDBOX_ORGANIZATION_ID: randomUUID(),
		SUPERSET_SANDBOX_REPOSITORIES: "[]",
		SUPERSET_SANDBOX_IMAGE_TAG: SANDBOX_IMAGE_NAME,
		SUPERSET_SANDBOX_PROVIDER: "vercel",
	};
	return {
		identity,
		hostSecret: await sandboxHostSecretFor(workspaceId),
		managedEnv: {},
		networkPolicy: "allow-all" as const,
		vcpus: GOLDEN_BOX_VCPUS,
	};
}
const environment = {
	sourceKind: "image" as const,
	sourceRef: SANDBOX_IMAGE_NAME,
	region: DEFAULT_SANDBOX_REGION,
};
async function sh(name: string, script: string): Promise<string> {
	const box = await Sandbox.get({ ...credentials, name, resume: false });
	const done = await box.runCommand({
		cmd: "bash",
		args: ["-c", script],
		sudo: true,
	});
	return (await done.stdout()).trim();
}
const bootLog = (name: string) =>
	sh(name, `cat ${SANDBOX_PATHS.bootLog} 2>/dev/null`);
const phaseMs = (log: string, phase: string) =>
	Number(
		log
			.split("\n")
			.find((line) => line.includes(` ${phase}`))
			?.split(" ")[0] ?? NaN,
	);

try {
	const workspaceA = randomUUID();
	const claimA = await claimFor(workspaceA);
	await lib.provisionSandbox({
		name: names.a,
		environment,
		claim: claimA,
		workspaceDrive: driveA,
	});
	await lib.wakeSandbox({
		providerSandboxId: names.a,
		claim: claimA,
		workspaceDrive: driveA,
	});
	const mount = await sh(
		names.a,
		`findmnt -no OPTIONS ${SANDBOX_PATHS.workspaceDrive}`,
	);
	check("drive mounted read-write", /(^|,)rw(,|$)/.test(mount), mount);
	const owner = await sh(names.a, `cat ${SANDBOX_PATHS.workspaceDriveOwner}`);
	check("owner file holds the workspace id", owner === workspaceA, owner);
	const logA = await bootLog(names.a);
	check("boot stamped drive.owned", logA.includes(" drive.owned"));
	const bootA = phaseMs(logA, "host.ready") - phaseMs(logA, "boot.start");

	await sh(
		names.a,
		`echo ovl-slice-${tag} > ${SANDBOX_PATHS.workspaceDrive}/probe.txt && sync`,
	);
	const wakes: number[] = [];
	for (let cycle = 1; cycle <= 3; cycle++) {
		await (
			await Sandbox.get({ ...credentials, name: names.a, resume: false })
		).stop();
		const at = Date.now();
		await lib.wakeSandbox({
			providerSandboxId: names.a,
			claim: claimA,
			workspaceDrive: driveA,
		});
		wakes.push(Date.now() - at);
		const probe = await sh(
			names.a,
			`cat ${SANDBOX_PATHS.workspaceDrive}/probe.txt`,
		);
		check(
			`file survives stop/wake ${cycle}`,
			probe === `ovl-slice-${tag}`,
			probe,
		);
	}
	log(`wake times ms: ${wakes.join(", ")}`);

	// Archive on the box is the reap's stop stage and no delete: the 7-day grace keeps the box and its drive.
	await lib.stopSandbox(names.a);
	await lib.waitForDriveDetached(driveA);
	const kept = await Drive.get({ ...credentials, name: driveA }).then(
		() => true,
		() => false,
	);
	const boxKept = await Sandbox.get({
		...credentials,
		name: names.a,
		resume: false,
	}).then(
		() => true,
		() => false,
	);
	check("after archive the box and its drive still exist", kept && boxKept);
	await lib.wakeSandbox({
		providerSandboxId: names.a,
		claim: claimA,
		workspaceDrive: driveA,
	});
	const unarchived = await sh(
		names.a,
		`cat ${SANDBOX_PATHS.workspaceDrive}/probe.txt`,
	);
	check(
		"an unarchive within the grace wakes with the file intact",
		unarchived === `ovl-slice-${tag}`,
		unarchived,
	);

	await (
		await Sandbox.get({ ...credentials, name: names.a, resume: false })
	).stop();
	await lib.waitForDriveDetached(driveA);
	const claimB = await claimFor(randomUUID());
	await lib.provisionSandbox({
		name: names.b,
		environment,
		claim: claimB,
		workspaceDrive: driveA,
	});
	let refused = "";
	for (let i = 0; i < 60 && !refused; i++) {
		refused =
			(await bootLog(names.b))
				.split("\n")
				.find((line) => line.includes("boot.refused")) ?? "";
		if (!refused) await new Promise((resolve) => setTimeout(resolve, 2_000));
	}
	check(
		"another workspace's drive is refused at boot",
		refused.includes(`belongs to workspace ${workspaceA}`),
		refused,
	);
	await lib.deleteSandbox(names.b);

	const claimC = await claimFor(randomUUID());
	await lib.provisionSandbox({ name: names.c, environment, claim: claimC });
	await lib.wakeSandbox({ providerSandboxId: names.c, claim: claimC });
	const logC = await bootLog(names.c);
	check(
		"without a drive: no drive mounted and no owner stamp",
		!logC.includes("drive.owned") &&
			(await sh(
				names.c,
				`mountpoint -q ${SANDBOX_PATHS.workspaceDrive} && echo yes || echo no`,
			)) === "no",
	);
	const bootC = phaseMs(logC, "host.ready") - phaseMs(logC, "boot.start");
	log(
		`first boot ms (boot.start to host.ready): with drive ${bootA}, without ${bootC}`,
	);

	// teardownBox's drive half, without its database check: delete the box, wait for the drive, delete it.
	process.env.VERCEL_ENV = "production";
	await lib.deleteSandbox(names.a);
	await lib.waitForDriveDetached(driveA);
	await lib.deleteDrive(driveA);
	const gone = await Drive.get({ ...credentials, name: driveA }).then(
		() => false,
		(error) => error instanceof APIError && error.response.status === 404,
	);
	check("after teardown Drive.get answers 404", gone);
} catch (error) {
	check("run finished", false, String(error).slice(0, 300));
} finally {
	for (const name of Object.values(names)) {
		await Sandbox.get({ ...credentials, name, resume: false })
			.then((box) => box.delete())
			.catch(() => {});
	}
	await lib.waitForDriveDetached(driveA).catch(() => {});
	await Drive.get({ ...credentials, name: driveA })
		.then((drive) => drive.delete())
		.catch(() => {});
	log("cleanup: every ovl-slice box and drive deleted");
}
const failed = results.filter(([, ok]) => !ok).length;
log(`${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
