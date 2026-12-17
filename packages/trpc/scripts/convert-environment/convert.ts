import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { SANDBOX_IMAGE_NAME } from "@superset/shared/constants";
import {
	renderContractShell,
	SANDBOX_PATHS,
	sandboxAgentToolsDrive,
} from "@superset/shared/sandbox/contract";
import { Drive, type SandboxRegion } from "@vercel/sandbox";
import {
	DRIVE_INHERITED_IDENTITY,
	deleteSandbox,
	findDrive,
	getSandbox,
	INHERITED_IDENTITY,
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
import { bucketDiff } from "./tree-buckets";

export const WORK = `${SANDBOX_PATHS.workspaceDrive}/.convert`;
export const MOVE_LIMIT_MS = 40 * 60 * 1000;
const HOST_READY_LIMIT_MS = 45_000;
/** Work files stay under /tmp, which the root diff skips. */
const TMP = "/tmp/convert";
const CHECK_NAMES =
	"overlay dpkg-audit packages executables accounts host-ready home workspace".split(
		" ",
	);

export class Refusal extends Error {}

export interface Moved {
	seconds: number;
	/** Entries, bytes, digest and skipped sockets of the upper, equal on the fork and the drive. */
	upper: string;
	upperBytes: number;
	driveBytes: number;
	diff: {
		upperPaths: number;
		whiteouts: number;
		conflicts: string[];
		/** Account files both changed, merged per entry instead. */
		accountsMerged: string[];
		goldenTrees: string[];
		statusFromGolden: number;
		droppedWithImage: number;
		notCopied: string[];
		/** User links into a tree the bundle fills, left to the lower's own. */
		bundleLinks: string[];
	};
}

const onBox = (file: string) => readFile(join(import.meta.dir, "on-box", file));
/** Today's contract: an old box's /etc/superset/contract.sh predates names the scripts read. */
const CONTRACT = Buffer.from(renderContractShell());

const fields = (out: string) =>
	Object.fromEntries(
		out
			.trim()
			.split("\n")
			.map((line) => [line.split(" ")[0], line.slice(line.indexOf(" ") + 1)]),
	) as Record<string, string | undefined>;

export type Manifest = Awaited<ReturnType<typeof manifestOf>>;

export async function manifestOf(
	run: Run,
	box: string,
	image: string,
	base: Base,
) {
	const made = await run.make(() =>
		createScratch({
			name: box,
			runPrefix: run.prefix,
			image,
			region: base.region,
			mounts: agentsMount(base.agents),
		}),
	);
	const digest = imageDigest(made.image);
	if (!digest) throw new Error(`${box} reports no image digest`);
	await boot(box, base.conf);
	await upload(box, `${TMP}/rootdiff.py`, await onBox("rootdiff.py"));
	await mustRun(
		box,
		`python3 -I ${TMP}/rootdiff.py manifest / ${TMP}/m.tsv && python3 -I ${TMP}/rootdiff.py accounts / ${TMP}/accounts.json && python3 -I ${TMP}/rootdiff.py lists / ${TMP}/lists`,
	);
	const manifest = {
		digest,
		tsv: await download(box, `${TMP}/m.tsv`),
		status: await download(box, "/var/lib/dpkg/status"),
		accounts: await download(box, `${TMP}/accounts.json`),
		lists: await download(box, `${TMP}/lists`),
	};
	await deleteSandbox(box, { madeByCaller: true });
	return manifest;
}

/** The digest the image tag has now, which a wake of the moved workspace gets. */
export async function tagDigest(run: Run, box: string, region: string) {
	const made = await run.make(() =>
		createScratch({
			name: box,
			runPrefix: run.prefix,
			image: SANDBOX_IMAGE_NAME,
			region,
			mounts: {},
		}),
	);
	await deleteSandbox(box, { madeByCaller: true });
	const digest = imageDigest(made.image);
	if (!digest) throw new Error(`${box} reports no image digest`);
	return digest;
}

export const manifestScriptSha = async () =>
	new Bun.CryptoHasher("sha256")
		.update(await onBox("rootdiff.py"))
		.digest("hex");

export type Facts = Awaited<ReturnType<typeof goldenFacts>>;

/** `skip`: box paths the move deletes, so the copy cannot have them. */
export async function goldenFacts(box: string, skip: readonly string[]) {
	await waitStatus(box, "running");
	await upload(box, `${TMP}/check.sh`, await onBox("check.sh"), 0o755);
	await upload(box, `${TMP}/contract.sh`, CONTRACT);
	await upload(box, `${TMP}/rootdiff.py`, await onBox("rootdiff.py"));
	const trees = fields(
		await mustRun(box, `bash ${TMP}/check.sh facts ${TMP} ${skip.join(" ")}`),
	);
	return {
		executables: await download(box, `${TMP}/executables`),
		audit: await download(box, `${TMP}/audit`),
		homeBuckets: (await download(box, `${TMP}/home.buckets`)).toString(),
		home: trees.home,
		/** Paths of the first read the home no longer had when read again after the move. */
		homeLost: "",
		workspace: trees.workspace,
	};
}

async function move(box: string, limitMs: number): Promise<Moved> {
	await mustRun(
		box,
		`nohup bash -c 'bash ${WORK}/move.sh > ${TMP}/move.log 2>&1; echo $? > ${TMP}/move.done' > /dev/null 2>&1 < /dev/null &`,
	);
	const deadline = Date.now() + limitMs;
	for (;;) {
		const done = (
			await mustRun(box, `cat ${TMP}/move.done || true`, { safeToRepeat: true })
		).trim();
		if (done) {
			const log = (
				await mustRun(box, `cat ${TMP}/move.log`, { safeToRepeat: true })
			).trim();
			if (done !== "0")
				throw new Error(`move exited ${done}: ${log.slice(-800)}`);
			return JSON.parse(log.split("\n").at(-1) ?? "") as Moved;
		}
		if (Date.now() > deadline)
			throw new Error(`the move took over ${limitMs / 60_000} minutes`);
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

export type Base = { region: string; agents: string | null; conf: string };

/** Everything --apply does but the record; the converted drive is `<prefix>drive`. */
export async function testRun(args: {
	environment: EnvironmentRow;
	run: Run;
	repositoryUrl: string | null;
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
			region: env.region as SandboxRegion,
		}),
	);

	const [today, facts] = await Promise.all([
		manifestOf(run, name("new"), SANDBOX_IMAGE_NAME, base),
		run
			.make(() =>
				createScratch({
					name: src,
					runPrefix: run.prefix,
					golden: env.sourceRef,
					region: env.region,
					mounts: driveMount(drive),
				}),
			)
			.then(() => goldenFacts(src, INHERITED_IDENTITY)),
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

	const moveResult = await moveOnto(src, old, today, facts, true);
	const { moved, packages, dropped, accounts } = moveResult;
	args.log(`  home      re-copied ${moveResult.recopied}`);
	const checks = await checkOnFork(run, {
		drive,
		chk,
		base: { ...base, conf: conf(true) },
		imageDigest: today.digest,
		facts: moveResult.facts,
		packages,
		dropped,
		accounts,
	});
	return { moved, checks, drive };
}

/**
 * Runs move.sh on `src` against the two manifests, re-copies the home buckets that differ from the
 * home as read again, then deletes `src`. `facts` comes back with that home. `dropIdentity` is for templates.
 */
export async function moveOnto(
	src: string,
	old: Manifest,
	today: Manifest,
	facts: Facts,
	dropIdentity: boolean,
	moveLimitMs = MOVE_LIMIT_MS,
) {
	for (const [file, content, mode] of [
		["rootdiff.py", await onBox("rootdiff.py"), 0o644],
		["move.sh", await onBox("move.sh"), 0o755],
		["contract.sh", CONTRACT, 0o644],
		["b_old.tsv", old.tsv, 0o644],
		["b_new.tsv", today.tsv, 0o644],
		["status.b_old", old.status, 0o644],
		["status.b_new", today.status, 0o644],
		["accounts.b_old.json", old.accounts, 0o600],
		["accounts.b_new.json", today.accounts, 0o600],
		["lists.b_new", today.lists, 0o644],
	] as const) {
		await upload(src, `${WORK}/${file}`, content, mode);
	}
	const moved = await move(src, moveLimitMs);
	const packages = await download(src, `${WORK}/packages.expected`);
	const dropped = await download(src, `${WORK}/dropped.list`);
	const accounts = await download(src, `${WORK}/accounts.expected`);
	const again = fields(
		await mustRun(
			src,
			`bash ${TMP}/check.sh home-again ${TMP} ${dropIdentity ? INHERITED_IDENTITY.join(" ") : ""}`,
		),
	);
	const reread = {
		...facts,
		home: again.home,
		homeBuckets: (await download(src, `${TMP}/home.buckets`)).toString(),
		homeLost: again.lost ?? "",
	};
	await mustRun(
		src,
		`rm -rf -- ${dropIdentity ? DRIVE_INHERITED_IDENTITY.join(" ") : ""} ${WORK} && sync`,
	);
	await deleteSandbox(src, { madeByCaller: true });
	return {
		moved,
		packages,
		dropped,
		accounts,
		facts: reread,
		recopied: again.recopied || "none",
	};
}

/** Boots today's image with an overlay root on a fork of `drive` and runs the checks. */
export async function checkOnFork(
	run: Run,
	args: {
		drive: string;
		chk: string;
		base: Base;
		imageDigest: string;
		facts: Facts;
		packages: Buffer;
		/** Paths the move left to today's image, which no longer has them: not expected on the copy. */
		dropped: Buffer;
		/** "user|group NAME ID" for each account the golden added or changed: the copy must have it. */
		accounts: Buffer;
	},
) {
	const { drive, chk, base, facts, packages } = args;
	await forkDrive(run, drive, chk);
	await run.make(() =>
		createScratch({
			name: chk,
			runPrefix: run.prefix,
			image: `${SANDBOX_IMAGE_NAME}@${args.imageDigest}`,
			region: base.region,
			mounts: { ...agentsMount(base.agents), ...driveMount(chk) },
		}),
	);
	await upload(chk, "/root/check/check.sh", await onBox("check.sh"), 0o755);
	await upload(chk, "/root/check/contract.sh", CONTRACT);
	await upload(chk, "/root/check/rootdiff.py", await onBox("rootdiff.py"));
	await upload(chk, "/root/check/packages", packages);
	await upload(chk, "/root/check/executables", facts.executables);
	await upload(chk, "/root/check/audit", facts.audit);
	await upload(chk, "/root/check/accounts", args.accounts);
	await upload(chk, "/root/check/dropped", args.dropped);
	const tree = async (path: string, env = "") =>
		(await mustRun(chk, `${env}bash /root/check/check.sh tree ${path}`)).trim();
	const home = await tree(
		SANDBOX_PATHS.driveHome,
		"TREE_BUCKETS=/root/check/home.buckets ",
	);
	const workspace = await tree(SANDBOX_PATHS.driveWorkspace);
	const hostReadyMs = await boot(chk, base.conf);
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
	const digestOf = (tree: string | undefined) =>
		tree?.split(" ").slice(0, 3).join(" ");
	const same = (golden: string | undefined, box: string) =>
		`${golden !== undefined && digestOf(golden) === digestOf(box) ? "PASS" : "FAIL"} ${box} of ${golden ?? "?"} (entries bytes digest)`;
	Object.assign(printed, {
		"host-ready": `${hostUp.trim() && hostReadyMs <= HOST_READY_LIMIT_MS ? "PASS" : "FAIL"} ${(hostReadyMs / 1000).toFixed(0)} s${hostUp.trim() ? "" : ", host-service not running"}`,
		home: facts.homeLost
			? `FAIL lost on the source during the move: ${facts.homeLost}`
			: `${same(facts.home, home)}${
					digestOf(facts.home) === digestOf(home)
						? ""
						: ` differs in ${bucketDiff(facts.homeBuckets, await mustRun(chk, "cat /root/check/home.buckets"))}`
				}`,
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
	return checks;
}
