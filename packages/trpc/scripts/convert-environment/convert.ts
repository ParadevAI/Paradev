import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { SANDBOX_IMAGE_NAME } from "@superset/shared/constants";
import {
	SANDBOX_PATHS,
	sandboxAgentToolsDrive,
} from "@superset/shared/sandbox/contract";
import { Drive } from "@vercel/sandbox";
import {
	DRIVE_INHERITED_IDENTITY,
	deleteSandbox,
	findDrive,
	getSandbox,
	stopSandbox,
	waitForDriveDetached,
} from "../../src/lib/sandbox/vercel";
import {
	agentsMount,
	boot,
	createImageBox,
	credentials,
	download,
	driveMount,
	forkGolden,
	identity,
	imageDigest,
	mustRun,
	run as runOnBox,
	upload,
	waitStatus,
} from "./box";
import type { EnvironmentRow } from "./record";
import type { Run } from "./scratch";

const ON_BOX = join(import.meta.dir, "on-box");
const WORK = `${SANDBOX_PATHS.workspaceDrive}/.convert`;
const MOVE_LIMIT_MS = 40 * 60 * 1000;
const HOST_READY_LIMIT_MS = 45_000;
export const CHECK_NAMES = [
	"overlay",
	"dpkg-audit",
	"packages",
	"executables",
	"host-ready",
	"home",
	"workspace",
];

/** The run cannot go on, and nothing it would do could change that. */
export class Refusal extends Error {}

export interface CheckResult {
	name: string;
	pass: boolean;
	detail: string;
}

export interface Moved {
	seconds: number;
	upperBytes: number;
	driveBytes: number;
	diff: {
		upperPaths: number;
		whiteouts: number;
		conflicts: string[];
		statusAdded: number;
	};
}

const onBox = (file: string) => readFile(join(ON_BOX, file));

async function manifestOf(args: {
	run: Run;
	box: string;
	image: string;
	region: string;
	agents: string | null;
	conf: string;
}) {
	const box = await args.run.make(() =>
		createImageBox({
			name: args.box,
			image: args.image,
			region: args.region,
			mounts: agentsMount(args.agents),
		}),
	);
	const digest = imageDigest(box.image);
	if (!digest) throw new Error(`${args.box} reports no image digest`);
	await boot(args.box, args.conf);
	await upload(args.box, "/root/rootdiff.py", await onBox("rootdiff.py"));
	await mustRun(
		args.box,
		"python3 -I /root/rootdiff.py manifest / /root/m.tsv",
	);
	const manifest = {
		digest,
		tsv: await download(args.box, "/root/m.tsv"),
		status: await download(args.box, "/var/lib/dpkg/status"),
	};
	await deleteSandbox(args.box, { madeByCaller: true });
	return manifest;
}

async function goldenFacts(box: string) {
	await waitStatus(box, "running");
	await upload(box, "/root/check/check.sh", await onBox("check.sh"), 0o755);
	const trees = await mustRun(
		box,
		"bash /root/check/check.sh facts /root/check",
	);
	const tree = Object.fromEntries(
		trees
			.trim()
			.split("\n")
			.map((line) => [line.split(" ")[0], line.split(" ").slice(1).join(" ")]),
	);
	return {
		packages: await download(box, "/root/check/packages"),
		executables: await download(box, "/root/check/executables"),
		home: tree.home,
		workspace: tree.workspace,
	};
}

async function move(box: string): Promise<Moved> {
	await mustRun(
		box,
		`rm -f /root/convert.done; nohup bash -c 'bash ${WORK}/move.sh > /root/convert.log 2>&1; echo $? > /root/convert.done' > /dev/null 2>&1 < /dev/null &`,
	);
	const deadline = Date.now() + MOVE_LIMIT_MS;
	for (;;) {
		const done = (
			await mustRun(box, "cat /root/convert.done 2>/dev/null || true")
		).trim();
		if (done) {
			const log = await mustRun(box, "cat /root/convert.log");
			if (done !== "0")
				throw new Error(`move exited ${done}: ${log.slice(-800)}`);
			return JSON.parse(log.trim().split("\n").at(-1) ?? "") as Moved;
		}
		if (Date.now() > deadline)
			throw new Error("the move did not finish in 40 minutes");
		await Bun.sleep(5000);
	}
}

export async function forkDrive(
	run: Run,
	from: string,
	to: string,
): Promise<void> {
	for (let tries = 0; !(await waitForDriveDetached(from)); tries++) {
		if (tries === 5) throw new Error(`${from} is still attached`);
	}
	await run.make(async () =>
		(await Drive.get({ ...credentials(), name: from })).fork({ name: to }),
	);
}

/** Everything --apply does but the record; the converted drive is `<prefix>drive`. */
export async function testRun(args: {
	environment: EnvironmentRow;
	run: Run;
	repositoryUrl: string;
	branch: string;
	log: (line: string) => void;
}) {
	const { environment: env, run, log } = args;
	const name = (role: string) => `${run.prefix}${role}`;
	const goldenDigest = imageDigest((await getSandbox(env.sourceRef))?.image);
	if (!goldenDigest)
		throw new Refusal(`golden ${env.sourceRef} reports no image digest`);
	const agentsName = sandboxAgentToolsDrive(env.region, env.bundleSha);
	const agents = (await findDrive(agentsName)) ? agentsName : null;
	const conf = (overlay: boolean) =>
		identity({
			bundleSha: env.bundleSha,
			organizationId: env.organizationId,
			repositoryUrl: args.repositoryUrl,
			branch: args.branch,
			overlay,
		});
	const drive = name("drive");
	await run.make(() =>
		Drive.getOrCreate({
			...credentials(),
			name: drive,
			region: env.region as "sfo1",
		}),
	);
	const src = name("src");

	const base = { run, region: env.region, agents, conf: conf(false) };
	const [manifests, facts] = await Promise.all([
		(async () => {
			const today = await manifestOf({
				...base,
				box: name("new"),
				image: SANDBOX_IMAGE_NAME,
			});
			if (today.digest === goldenDigest) return { today, old: today };
			const old = await manifestOf({
				...base,
				box: name("base"),
				image: `${SANDBOX_IMAGE_NAME}@${goldenDigest}`,
			}).catch((error: unknown) => {
				throw new Refusal(
					`the golden's image ${goldenDigest.slice(7, 19)} cannot boot: ${String(error).slice(0, 300)}`,
				);
			});
			return { today, old };
		})(),
		run
			.make(() => forkGolden({ name: src, golden: env.sourceRef, drive }))
			.then(() => goldenFacts(src)),
	]);
	const { today, old } = manifests;
	log(
		`  golden    ${env.sourceRef}  image ${goldenDigest.slice(7, 19)}  today ${today.digest.slice(7, 19)}`,
	);

	for (const [file, content, mode] of [
		["rootdiff.py", await onBox("rootdiff.py"), 0o644],
		["move.sh", await onBox("move.sh"), 0o755],
		["b_old.tsv", old.tsv, 0o644],
		["b_new.tsv", today.tsv, 0o644],
		["status.b_old", old.status, 0o644],
		["status.b_new", today.status, 0o644],
	] as const) {
		await upload(src, `${WORK}/${file}`, content, mode);
	}
	const moved = await move(src);
	await mustRun(
		src,
		`rm -rf -- ${DRIVE_INHERITED_IDENTITY.join(" ")} ${WORK} && sync`,
	);
	await stopSandbox(src);
	await waitStatus(src, "stopped");
	await deleteSandbox(src, { madeByCaller: true });

	const chk = name("chk");
	await forkDrive(run, drive, chk);
	// No network: the copied docker data may hold restart-always containers.
	await run.make(() =>
		createImageBox({
			name: chk,
			image: SANDBOX_IMAGE_NAME,
			region: env.region,
			mounts: { ...agentsMount(agents), ...driveMount(chk) },
			networkPolicy: "deny-all",
		}),
	);
	await upload(chk, "/root/check/check.sh", await onBox("check.sh"), 0o755);
	await upload(chk, "/root/check/packages", facts.packages);
	await upload(chk, "/root/check/executables", facts.executables);
	const tree = async (path: string) =>
		(await mustRun(chk, `bash /root/check/check.sh tree ${path}`)).trim();
	const [home, workspace] = [
		await tree(SANDBOX_PATHS.driveHome),
		await tree(SANDBOX_PATHS.driveWorkspace),
	];
	const hostReadyMs = await boot(chk, conf(true));
	const hostUp =
		(await runOnBox(chk, "pgrep -f host-service.js > /dev/null")).exitCode ===
		0;
	const verified = await mustRun(
		chk,
		`${SANDBOX_PATHS.overlayRootCommand} run bash /root/check/check.sh verify /root/check`,
	);
	const printed: CheckResult[] = [
		...verified.matchAll(/^CHECK (\S+) (PASS|FAIL) ?(.*)$/gm),
	].map((match) => ({
		name: match[1] ?? "",
		pass: match[2] === "PASS",
		detail: (match[3] ?? "").trim(),
	}));
	const sameTree = (
		checkName: string,
		golden: string | undefined,
		box: string,
	): CheckResult => ({
		name: checkName,
		pass: golden !== undefined && golden === box,
		detail: `${box} of ${golden ?? "?"} (files bytes)`,
	});
	printed.push(
		{
			name: "host-ready",
			pass: hostUp && hostReadyMs <= HOST_READY_LIMIT_MS,
			detail: `${(hostReadyMs / 1000).toFixed(0)} s${hostUp ? "" : ", host-service not running"}`,
		},
		sameTree("home", facts.home, home),
		sameTree("workspace", facts.workspace, workspace),
	);
	const checks = CHECK_NAMES.map(
		(checkName) =>
			printed.find((check) => check.name === checkName) ?? {
				name: checkName,
				pass: false,
				detail: "not printed",
			},
	);
	return {
		goldenDigest,
		todayDigest: today.digest,
		moved,
		hostReadyMs,
		checks,
		drive,
	};
}
