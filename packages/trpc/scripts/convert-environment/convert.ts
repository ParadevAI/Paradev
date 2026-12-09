import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { SANDBOX_IMAGE_NAME } from "@superset/shared/constants";
import {
	SANDBOX_PATHS,
	sandboxAgentToolsDrive,
	sandboxTemplateDrive,
} from "@superset/shared/sandbox/contract";
import { Drive } from "@vercel/sandbox";
import { DRIVE_INHERITED_IDENTITY } from "../../src/lib/sandbox/vercel";
import {
	agentsMount,
	boot,
	createImageBox,
	credentials,
	download,
	driveMount,
	findBox,
	findDrive,
	forkGolden,
	identity,
	imageDigest,
	mustRun,
	run,
	stopBox,
	upload,
	waitStatus,
} from "./box";
import { scratchBox, scratchDrive } from "./names";
import type { EnvironmentRow } from "./record";
import {
	type CheckResult,
	type MoveResult,
	parseChecks,
	parseMove,
	parseTree,
} from "./report";
import type { Scratch } from "./scratch";

const ON_BOX = join(import.meta.dir, "on-box");
const CACHE = join(homedir(), ".cache", "paradev-convert", "manifests");
const DRIVE_DIR = SANDBOX_PATHS.workspaceDrive;
const WORK = `${DRIVE_DIR}/.convert`;
const MOVE_LIMIT_MS = 40 * 60 * 1000;
export const HOST_READY_LIMIT_MS = 45_000;

const TREES = (home: string, workspace: string) =>
	[home, workspace]
		.map(
			(dir) =>
				`echo "tree $(find ${dir} -xdev | wc -l) $(find ${dir} -xdev -type f -printf '%s\\n' | awk '{ s += $1 } END { print s + 0 }')"`,
		)
		.join("; ");

const PACKAGES = `dpkg-query -W -f '\${db:Status-Abbrev} \${Package}\\n' | awk '$1 == "ii" { print $2 }' | sort -u`;

const EXECUTABLE_DIRS = [
	"/usr/local/bin",
	"/usr/local/sbin",
	`${SANDBOX_PATHS.home}/.local/bin`,
	`${SANDBOX_PATHS.home}/.bun/bin`,
	`${SANDBOX_PATHS.home}/.cargo/bin`,
	`${SANDBOX_PATHS.home}/go/bin`,
	`${SANDBOX_PATHS.home}/.npm-global/bin`,
];
const EXECUTABLES = `for d in ${EXECUTABLE_DIRS.join(" ")}; do [ -d "$d" ] && find "$d" -maxdepth 1 \\( -type f -o -type l \\) -print; done | while IFS= read -r p; do [ -x "$p" ] && echo "$p"; done; true`;

export interface GoldenFacts {
	packages: string[];
	executables: string[];
	home: { count: number; bytes: number };
	workspace: { count: number; bytes: number };
}

export interface TestRunResult {
	mode: "new" | "fallback";
	goldenDigest: string | null;
	todayDigest: string;
	baseManifest: "cached" | "recorded" | "none";
	move: MoveResult;
	hostReadyMs: number;
	checks: CheckResult[];
	templateDrive: string;
}

interface Manifest {
	tsv: Buffer;
	status: Buffer;
}

async function cached(key: string): Promise<Manifest | null> {
	try {
		return {
			tsv: await readFile(join(CACHE, `${key}.tsv.gz`)),
			status: await readFile(join(CACHE, `${key}.status`)),
		};
	} catch {
		return null;
	}
}

/** Today's image's manifest after a plain boot on the environment's bundle; the box is made only when not cached. */
async function manifestOf(args: {
	image: string;
	digest: string | null;
	bundleSha: string;
	region: string;
	box: string;
	conf: string;
	agentsDrive: string | null;
}): Promise<{ manifest: Manifest; digest: string; recorded: boolean }> {
	const key = (digest: string) =>
		`${digest.slice(7, 23)}-${args.bundleSha.slice(0, 12)}`;
	if (args.digest) {
		const hit = await cached(key(args.digest));
		if (hit) return { manifest: hit, digest: args.digest, recorded: false };
	}
	const box = await createImageBox({
		name: args.box,
		image: args.image,
		region: args.region,
		mounts: agentsMount(args.agentsDrive),
	});
	const digest = imageDigest(box.image);
	if (!digest) throw new Error(`${args.box} reports no image digest`);
	const hit = await cached(key(digest));
	if (hit) return { manifest: hit, digest, recorded: false };
	await boot(args.box, args.conf);
	await upload(
		args.box,
		"/root/rootdiff.py",
		await readFile(join(ON_BOX, "rootdiff.py")),
	);
	await mustRun(args.box, "python3 -I /root/rootdiff.py manifest /root/b.tsv");
	const manifest = {
		tsv: Buffer.from(
			Bun.gzipSync(new Uint8Array(await download(args.box, "/root/b.tsv"))),
		),
		status: await download(args.box, "/var/lib/dpkg/status"),
	};
	await mkdir(CACHE, { recursive: true });
	await writeFile(join(CACHE, `${key(digest)}.tsv.gz`), manifest.tsv);
	await writeFile(join(CACHE, `${key(digest)}.status`), manifest.status);
	return { manifest, digest, recorded: true };
}

async function goldenFacts(box: string): Promise<GoldenFacts> {
	const [packages, executables, trees] = await Promise.all([
		mustRun(box, PACKAGES),
		mustRun(box, EXECUTABLES),
		mustRun(box, TREES(SANDBOX_PATHS.home, SANDBOX_PATHS.workspace)),
	]);
	const [home = "", workspace = ""] = trees.trim().split("\n");
	return {
		packages: packages.split("\n").filter(Boolean),
		executables: executables.split("\n").filter(Boolean),
		home: parseTree(home),
		workspace: parseTree(workspace),
	};
}

async function move(
	box: string,
	mode: "new" | "fallback",
): Promise<MoveResult> {
	await run(
		box,
		`rm -f /root/convert.done; nohup bash -c 'bash ${WORK}/move.sh ${mode} > /root/convert.log 2>&1; echo $? > /root/convert.done' > /dev/null 2>&1 < /dev/null &`,
		{ detached: true },
	);
	const deadline = Date.now() + MOVE_LIMIT_MS;
	for (;;) {
		const done = (
			await run(box, "cat /root/convert.done 2>/dev/null")
		).stdout.trim();
		if (done) {
			const log = (await run(box, "cat /root/convert.log")).stdout;
			if (done !== "0")
				throw new Error(`move exited ${done}: ${log.slice(-800)}`);
			return parseMove(log, await mustRun(box, `cat ${WORK}/report.txt`));
		}
		if (Date.now() > deadline)
			throw new Error("the move did not finish in 40 minutes");
		await Bun.sleep(5000);
	}
}

function checkScript(facts: GoldenFacts): string {
	const packages = Buffer.from(facts.packages.join("\n")).toString("base64");
	const executables = Buffer.from(facts.executables.join("\n")).toString(
		"base64",
	);
	return `set -u
fs="$(findmnt -no FSTYPE /)"
[ "$fs" = overlay ] && echo "CHECK overlay PASS" || echo "CHECK overlay FAIL root is $fs"
update-ca-certificates > /dev/null 2>&1; ldconfig
audit="$(dpkg --audit 2>&1)"
[ -z "$audit" ] && echo "CHECK dpkg-audit PASS" || echo "CHECK dpkg-audit FAIL $(echo "$audit" | head -3 | tr '\\n' ' ')"
echo ${packages} | base64 -d | sort -u > /tmp/golden-packages
${PACKAGES} > /tmp/box-packages
total=$(wc -l < /tmp/golden-packages); missing="$(comm -23 /tmp/golden-packages /tmp/box-packages)"; n=$(printf '%s' "$missing" | grep -c . || true)
[ "$n" = 0 ] && echo "CHECK packages PASS $total/$total" || echo "CHECK packages FAIL $((total - n))/$total missing $(echo $missing | head -c 300)"
ok=0; all=0; bad=""
while IFS= read -r p; do [ -n "$p" ] || continue; all=$((all + 1)); if [ -x "$p" ] && [ -e "$(readlink -f "$p")" ]; then ok=$((ok + 1)); else bad="$bad $p"; fi; done < <(echo ${executables} | base64 -d)
[ "$ok" = "$all" ] && echo "CHECK executables PASS $ok/$all" || echo "CHECK executables FAIL $ok/$all missing$bad"`;
}

function treeCheck(
	name: string,
	golden: { count: number; bytes: number },
	box: { count: number; bytes: number },
): CheckResult {
	return {
		name,
		pass: golden.count === box.count && golden.bytes === box.bytes,
		detail: `${box.count}/${golden.count} files, ${box.bytes}/${golden.bytes} bytes`,
	};
}

/**
 * Everything --apply does except the record: the template drive is left for
 * the caller, which keeps it only on --apply with every check passed.
 */
export async function testRun(args: {
	environment: EnvironmentRow;
	runId: string;
	buildId: string | null;
	scratch: Scratch;
	repositoryUrl: string;
	branch: string;
	log: (line: string) => void;
}): Promise<TestRunResult> {
	const { environment: env, runId, scratch, log } = args;
	const golden = await findBox(env.sourceRef);
	const goldenDigest = imageDigest(golden?.image);
	const agents = sandboxAgentToolsDrive(env.region, env.bundleSha);
	const agentsDrive = (await findDrive(agents)) ? agents : null;
	const conf = (overlay: boolean) =>
		identity({
			bundleSha: env.bundleSha,
			organizationId: env.organizationId,
			repositoryUrl: args.repositoryUrl,
			branch: args.branch,
			overlay,
		});

	const templateDrive = scratch.drive(
		args.buildId
			? sandboxTemplateDrive(env.id, args.buildId, env.region)
			: scratchDrive(env.id, runId, env.region),
	);
	await Drive.getOrCreate({
		...credentials(),
		name: templateDrive,
		region: env.region as "sfo1",
	});
	const src = scratch.box(scratchBox(env.id, runId, "src"));
	const newBase = scratch.box(scratchBox(env.id, runId, "new"));
	const oldBase = scratch.box(scratchBox(env.id, runId, "base"));

	const bases = (async () => {
		const today = await manifestOf({
			image: SANDBOX_IMAGE_NAME,
			digest: null,
			bundleSha: env.bundleSha,
			region: env.region,
			box: newBase,
			conf: conf(false),
			agentsDrive,
		});
		if (!goldenDigest) return { today, old: null };
		if (goldenDigest === today.digest) {
			return { today, old: { ...today, recorded: false } };
		}
		const old = await manifestOf({
			image: `${SANDBOX_IMAGE_NAME}@${goldenDigest}`,
			digest: goldenDigest,
			bundleSha: env.bundleSha,
			region: env.region,
			box: oldBase,
			conf: conf(false),
			agentsDrive,
		}).catch((error: unknown) => {
			log(
				`  base      the golden's image cannot be booted (${String(error).slice(0, 160)}); using the dpkg fallback`,
			);
			return null;
		});
		return { today, old };
	})();
	const [{ today, old }, facts] = await Promise.all([
		bases,
		forkGolden({ name: src, golden: env.sourceRef, drive: templateDrive })
			.then(() => waitStatus(src, "running"))
			.then(() => goldenFacts(src)),
	]);
	await Promise.all([scratch.deleteNow(newBase), scratch.deleteNow(oldBase)]);
	const mode = old ? "new" : "fallback";
	log(
		`  golden    ${env.sourceRef}  image ${goldenDigest?.slice(7, 19) ?? "unknown"}  today ${today.digest.slice(7, 19)}  base manifest: ${!old ? "none (fallback)" : goldenDigest === today.digest ? "the golden's image is today's" : old.recorded ? "recorded" : "cached"}`,
	);

	await mustRun(src, `mkdir -p ${WORK}`);
	await upload(
		src,
		`${WORK}/rootdiff.py`,
		await readFile(join(ON_BOX, "rootdiff.py")),
	);
	await upload(
		src,
		`${WORK}/move.sh`,
		await readFile(join(ON_BOX, "move.sh")),
		0o755,
	);
	await upload(src, `${WORK}/b_new.tsv.gz`, today.manifest.tsv);
	await upload(src, `${WORK}/status.b_new`, today.manifest.status);
	if (old) {
		await upload(src, `${WORK}/b_old.tsv.gz`, old.manifest.tsv);
		await upload(src, `${WORK}/status.b_old`, old.manifest.status);
	}
	await mustRun(src, `gunzip -f ${WORK}/*.tsv.gz`);
	const moved = await move(src, mode);
	await mustRun(
		src,
		`rm -rf -- ${DRIVE_INHERITED_IDENTITY.join(" ")} ${WORK} && sync`,
	);
	await stopBox(src);
	await scratch.deleteNow(src);

	const checkDrive = scratch.drive(
		scratchDrive(env.id, runId, env.region, "chk"),
	);
	await waitDetached(templateDrive);
	await (await Drive.get({ ...credentials(), name: templateDrive })).fork({
		name: checkDrive,
	});
	const chk = scratch.box(scratchBox(env.id, runId, "chk"));
	await createImageBox({
		name: chk,
		image: SANDBOX_IMAGE_NAME,
		region: env.region,
		mounts: { ...agentsMount(agentsDrive), ...driveMount(checkDrive) },
	});
	const [home = "", workspace = ""] = (
		await mustRun(
			chk,
			TREES(SANDBOX_PATHS.driveHome, SANDBOX_PATHS.driveWorkspace),
		)
	)
		.trim()
		.split("\n");
	const hostReadyMs = await boot(chk, conf(true));
	const hostUp =
		(await run(chk, "pgrep -f host-service.js > /dev/null")).exitCode === 0;
	const inOverlay = await run(
		chk,
		`${SANDBOX_PATHS.overlayRootCommand} run bash -c "$(echo ${Buffer.from(checkScript(facts)).toString("base64")} | base64 -d)"`,
	);
	const checks = [
		...parseChecks(inOverlay.stdout),
		{
			name: "host-ready",
			pass: hostUp && hostReadyMs <= HOST_READY_LIMIT_MS,
			detail: `${(hostReadyMs / 1000).toFixed(0)} s${hostUp ? "" : ", host-service not running"}`,
		},
		treeCheck("home", facts.home, parseTree(home)),
		treeCheck("workspace", facts.workspace, parseTree(workspace)),
	];
	if (checks.length < 7) {
		throw new Error(
			`the check box printed too few checks: ${inOverlay.stdout}${inOverlay.stderr}`.slice(
				0,
				800,
			),
		);
	}
	return {
		mode,
		goldenDigest,
		todayDigest: today.digest,
		baseManifest: old ? (old.recorded ? "recorded" : "cached") : "none",
		move: moved,
		hostReadyMs,
		checks,
		templateDrive,
	};
}

async function waitDetached(name: string): Promise<void> {
	const deadline = Date.now() + 2 * 60 * 1000;
	while ((await findDrive(name))?.currentSandboxName) {
		if (Date.now() > deadline) throw new Error(`${name} is still attached`);
		await Bun.sleep(2000);
	}
}
