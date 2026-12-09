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
	createScratch,
	credentials,
	download,
	driveMount,
	identity,
	imageDigest,
	mustRun,
	upload,
	waitStatus,
} from "./box";
import type { EnvironmentRow } from "./record";
import type { Run } from "./scratch";

const WORK = `${SANDBOX_PATHS.workspaceDrive}/.convert`;
const MOVE_LIMIT_MS = 40 * 60 * 1000;
const HOST_READY_LIMIT_MS = 45_000;
export const CHECK_NAMES =
	"overlay dpkg-audit packages executables host-ready home workspace".split(
		" ",
	);

/** The run cannot go on, and nothing it would do could change that. */
export class Refusal extends Error {}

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

const onBox = (file: string) => readFile(join(import.meta.dir, "on-box", file));

/** `name value...` lines as a record. */
const fields = (out: string) =>
	Object.fromEntries(
		out
			.trim()
			.split("\n")
			.map((line) => [line.split(" ")[0], line.slice(line.indexOf(" ") + 1)]),
	) as Record<string, string | undefined>;

async function manifestOf(run: Run, box: string, image: string, base: Base) {
	const made = await run.make(() =>
		createScratch({
			name: box,
			image,
			region: base.region,
			mounts: agentsMount(base.agents),
		}),
	);
	const digest = imageDigest(made.image);
	if (!digest) throw new Error(`${box} reports no image digest`);
	await boot(box, base.conf);
	await upload(box, "/root/rootdiff.py", await onBox("rootdiff.py"));
	await mustRun(box, "python3 -I /root/rootdiff.py manifest / /root/m.tsv");
	const manifest = {
		digest,
		tsv: await download(box, "/root/m.tsv"),
		status: await download(box, "/var/lib/dpkg/status"),
	};
	await deleteSandbox(box, { madeByCaller: true });
	return manifest;
}

async function goldenFacts(box: string) {
	await waitStatus(box, "running");
	await upload(box, "/root/check/check.sh", await onBox("check.sh"), 0o755);
	const trees = fields(
		await mustRun(box, "bash /root/check/check.sh facts /root/check"),
	);
	return {
		packages: await download(box, "/root/check/packages"),
		executables: await download(box, "/root/check/executables"),
		home: trees.home,
		workspace: trees.workspace,
	};
}

async function move(box: string): Promise<Moved> {
	await mustRun(
		box,
		`rm -f /root/convert.done; nohup bash -c 'bash ${WORK}/move.sh > /root/convert.log 2>&1; echo $? > /root/convert.done' > /dev/null 2>&1 < /dev/null &`,
	);
	const deadline = Date.now() + MOVE_LIMIT_MS;
	for (;;) {
		const done = (await mustRun(box, "cat /root/convert.done || true")).trim();
		if (done) {
			const log = (await mustRun(box, "cat /root/convert.log")).trim();
			if (done !== "0")
				throw new Error(`move exited ${done}: ${log.slice(-800)}`);
			return JSON.parse(log.split("\n").at(-1) ?? "") as Moved;
		}
		if (Date.now() > deadline) throw new Error("the move took over 40 minutes");
		await Bun.sleep(5000);
	}
}

export async function forkDrive(run: Run, from: string, to: string) {
	for (let tries = 0; !(await waitForDriveDetached(from)); tries++) {
		if (tries === 5) throw new Error(`${from} is still attached`);
	}
	await run.make(async () =>
		(await Drive.get({ ...credentials(), name: from })).fork({ name: to }),
	);
}

interface Base {
	region: string;
	agents: string | null;
	conf: string;
}

/** Everything --apply does but the record; the converted drive is `<prefix>drive`. */
export async function testRun(args: {
	environment: EnvironmentRow;
	run: Run;
	repositoryUrl: string;
	branch: string;
	log: (line: string) => void;
}) {
	const { environment: env, run } = args;
	const name = (role: string) => `${run.prefix}${role}`;
	const goldenDigest = imageDigest((await getSandbox(env.sourceRef))?.image);
	if (!goldenDigest) {
		throw new Refusal(`golden ${env.sourceRef} reports no image digest`);
	}
	const agentsName = sandboxAgentToolsDrive(env.region, env.bundleSha);
	const conf = (overlay: boolean) => identity({ ...env, ...args, overlay });
	const base: Base = {
		region: env.region,
		agents: (await findDrive(agentsName)) ? agentsName : null,
		conf: conf(false),
	};
	const [drive, src, chk] = [name("drive"), name("src"), name("chk")];
	await run.make(() =>
		Drive.getOrCreate({
			...credentials(),
			name: drive,
			region: env.region as "sfo1",
		}),
	);

	const [today, facts] = await Promise.all([
		manifestOf(run, name("new"), SANDBOX_IMAGE_NAME, base),
		run
			.make(() =>
				createScratch({
					name: src,
					golden: env.sourceRef,
					region: env.region,
					mounts: driveMount(drive),
				}),
			)
			.then(() => goldenFacts(src)),
	]);
	const old =
		today.digest === goldenDigest
			? today
			: await manifestOf(
					run,
					name("base"),
					`${SANDBOX_IMAGE_NAME}@${goldenDigest}`,
					base,
				).catch((error: unknown) => {
					throw new Refusal(
						`the golden's image ${goldenDigest.slice(7, 19)} cannot boot: ${String(error).slice(0, 300)}`,
					);
				});
	args.log(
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

	await forkDrive(run, drive, chk);
	await run.make(() =>
		createScratch({
			name: chk,
			image: SANDBOX_IMAGE_NAME,
			region: env.region,
			mounts: { ...agentsMount(base.agents), ...driveMount(chk) },
		}),
	);
	await upload(chk, "/root/check/check.sh", await onBox("check.sh"), 0o755);
	await upload(chk, "/root/check/packages", facts.packages);
	await upload(chk, "/root/check/executables", facts.executables);
	const tree = async (path: string) =>
		(await mustRun(chk, `bash /root/check/check.sh tree ${path}`)).trim();
	const home = await tree(SANDBOX_PATHS.driveHome);
	const workspace = await tree(SANDBOX_PATHS.driveWorkspace);
	const hostReadyMs = await boot(chk, conf(true));
	const hostUp = await mustRun(chk, "pgrep -f host-service.js || true");
	const verified = await mustRun(
		chk,
		`${SANDBOX_PATHS.overlayRootCommand} run bash /root/check/check.sh verify /root/check`,
	);
	const printed = fields(
		[...verified.matchAll(/^CHECK (\S+ (?:PASS|FAIL).*)$/gm)]
			.map((match) => match[1])
			.join("\n"),
	);
	const same = (golden: string | undefined, box: string) =>
		`${golden !== undefined && golden === box ? "PASS" : "FAIL"} ${box} of ${golden ?? "?"} (files bytes)`;
	Object.assign(printed, {
		"host-ready": `${hostUp.trim() && hostReadyMs <= HOST_READY_LIMIT_MS ? "PASS" : "FAIL"} ${(hostReadyMs / 1000).toFixed(0)} s${hostUp.trim() ? "" : ", host-service not running"}`,
		home: same(facts.home, home),
		workspace: same(facts.workspace, workspace),
	});
	const checks = CHECK_NAMES.map((checkName) => {
		const line = printed[checkName] ?? "FAIL not printed";
		return {
			name: checkName,
			pass: line.startsWith("PASS"),
			detail: line.replace(/^(PASS|FAIL) ?/, ""),
		};
	});
	return { moved, hostReadyMs, checks, drive };
}
