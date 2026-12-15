/**
 * Moves an asleep saved-box workspace onto a workspace drive, from a fork of the box's last
 * snapshot: the box is never resumed and is kept, tagged, as the rollback. Run by hand only:
 * --project <Vercel project id> --database <Neon endpoint id> --workspace ID [--plan | --apply]
 * [--results FILE] [--min-asleep 10m] [--move-limit 3h] [--hold 6h], or --workspace ID --revert [--apply] [--discard-drive-writes]
 */
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { db } from "@superset/db/client";
import {
	cloudWorkspaceBoots,
	cloudWorkspaces,
	DRIVE_VERSION,
} from "@superset/db/schema";
import { SANDBOX_IMAGE_NAME } from "@superset/shared/constants";
import {
	SANDBOX_TAG_KEYS,
	sandboxAgentToolsDrive,
	sandboxWorkspaceDrive,
} from "@superset/shared/sandbox/contract";
import { Drive, Sandbox, type SandboxRegion, Snapshot } from "@vercel/sandbox";
import { and, count, eq, gt } from "drizzle-orm";
import { nudge } from "../../src/lib/realtime";
import { regionDrives } from "../../src/lib/sandbox/overlay-root";
import { findDrive } from "../../src/lib/sandbox/vercel";
import { nextSandboxNameFor } from "../../src/router/cloud-workspace/provision";
import { currentBundleSha } from "../../src/router/environment/current-bundle";
import {
	assertTargets,
	createScratch,
	credentials,
	driveMount,
	findBox,
	identity,
	imageDigest,
	KEEP_ALIVE_WINDOW_MS,
	unlessMissing,
} from "./box";
import {
	checkOnFork,
	goldenFacts,
	MOVE_LIMIT_MS,
	manifestOf,
	manifestScriptSha,
	moveOnto,
	tagDigest,
} from "./convert";
import { ManifestCache } from "./manifest-cache";
import { LONGEST_RUN_MS, newRunId, runPrefix, SWEEP_AGE_MS } from "./names";
import { retryDatabaseConnects } from "./network";
import { loadEnvironment } from "./record";
import { type Cleaned, cleanedLine, exitCode, Run } from "./scratch";
import {
	holdWakes,
	releaseWakes,
	switchBack,
	switchToDrive,
} from "./switch-row";
import {
	asleepMs,
	changedSince,
	decideWorkspaceAction,
	parseDuration,
	parseMinAsleep,
	savedBoxProblem,
} from "./workspace-action";

const { values: flags } = parseArgs({
	options: {
		workspace: { type: "string", multiple: true },
		plan: { type: "boolean" },
		apply: { type: "boolean" },
		revert: { type: "boolean" },
		"discard-drive-writes": { type: "boolean" },
		project: { type: "string" },
		database: { type: "string" },
		results: { type: "string" },
		"min-asleep": { type: "string" },
		"move-limit": { type: "string" },
		hold: { type: "string" },
	},
	strict: true,
});
const minAsleepMs = parseMinAsleep(flags["min-asleep"]);
const moveLimitMs = flags["move-limit"]
	? parseDuration("--move-limit", flags["move-limit"])
	: MOVE_LIMIT_MS;
if (
	LONGEST_RUN_MS - MOVE_LIMIT_MS + moveLimitMs + KEEP_ALIVE_WINDOW_MS >=
	SWEEP_AGE_MS
)
	throw new Error(
		`--move-limit ${flags["move-limit"]}: the run would outlive the scratch sweep age`,
	);
/** How long a held row may stay awake before the run gives up and ends the hold. */
const HOLD_WAIT_MS = 45 * 60 * 1000;
const holdMs = flags.hold ? parseDuration("--hold", flags.hold) : 0;
if (
	holdMs &&
	(!flags.apply ||
		holdMs < HOLD_WAIT_MS + LONGEST_RUN_MS - MOVE_LIMIT_MS + moveLimitMs)
)
	throw new Error(
		`--hold ${flags.hold}: needs --apply, and must outlast the wait and the whole run`,
	);
let releaseHold = async () => {};
const SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"] as const;
const log = (line: string) => console.log(line);
const cache = flags.results
	? new ManifestCache(join(dirname(flags.results), "base-manifests"), log)
	: null;

const mode = flags.plan
	? "plan"
	: flags.revert
		? "revert"
		: flags.apply
			? "apply"
			: "dry";

/** One JSON line per workspace; a run skips a workspace the same mode already finished, so a batch resumes. */
const record = (fields: Record<string, unknown>) => {
	if (!flags.results) return;
	const line = { at: new Date().toISOString(), mode, ...fields };
	appendFileSync(flags.results, `${JSON.stringify(line)}\n`);
};
/** Only a line of this mode that ended in PASS, SKIP or REFUSE: a dry PASS does not stop an --apply. */
const recorded = (id: string): string | undefined =>
	flags.results && existsSync(flags.results)
		? readFileSync(flags.results, "utf8")
				.split("\n")
				.map((line) => JSON.parse(line || "{}"))
				.find(
					(done) =>
						done.id === id &&
						done.mode === mode &&
						/^(PASS|SKIP|REFUSE)/.test(done.result ?? ""),
				)?.result
		: undefined;

const seenOf = (box: { currentSnapshotId?: string; updatedAt: Date }) => ({
	snapshot: box.currentSnapshotId,
	updatedAt: box.updatedAt.getTime(),
});

/** When the box's last snapshot expires, and whether it already has or was deleted. */
async function snapshotOf(box: { currentSnapshotId?: string } | null) {
	const snapshot = box?.currentSnapshotId
		? await unlessMissing(
				Snapshot.get({ ...credentials(), snapshotId: box.currentSnapshotId }),
			)
		: undefined;
	const expiresAt = snapshot?.expiresAt;
	const expired =
		snapshot === null
			? "deleted"
			: snapshot &&
					(snapshot.status !== "created" ||
						(expiresAt && expiresAt.getTime() < Date.now()))
				? (expiresAt?.toISOString() ?? snapshot.status)
				: undefined;
	return { expiresAt, expired, createdAt: snapshot?.createdAt };
}

async function describe(id: string) {
	const row = await db.query.cloudWorkspaces.findFirst({
		where: eq(cloudWorkspaces.id, id),
	});
	if (!row) throw new Error(`no cloud workspace ${id}`);
	const { environment, primaryRepository } = await loadEnvironment(
		row.environmentId,
	);
	const box = await findBox(row.providerSandboxId);
	const { expiresAt, expired, createdAt } = await snapshotOf(box);
	const action = decideWorkspaceAction({
		...row,
		region: environment.region,
		regionDrives: await regionDrives(environment.region),
		box: box && {
			status: box.status,
			persistent: box.persistent,
			asleepMs: asleepMs(box, createdAt, Date.now()),
			snapshot: box.currentSnapshotId,
			snapshotExpired: expired,
		},
		minAsleepMs,
	});
	const digest = imageDigest(box?.image);
	const archivedAt = environment.archivedAt?.toISOString();
	if (flags.plan)
		record({
			id,
			plan: action.kind,
			reason: action.reason,
			...(archivedAt ? { environmentArchivedAt: archivedAt } : {}),
		});
	log(
		`${row.id.slice(0, 8)} "${row.name}"  ${environment.region}  ${row.status}  ${row.providerSandboxId}  image ${digest?.slice(7, 19) ?? "-"}  snapshot expires ${expiresAt?.toISOString() ?? "never"}  ${action.kind} (${action.reason})`,
	);
	if (archivedAt) log(`  note      its environment was archived ${archivedAt}`);
	return {
		row,
		region: environment.region,
		primaryRepository,
		digest,
		action,
		seen: box && seenOf(box),
	};
}

type Described = Awaited<ReturnType<typeof describe>>;

/** Awake, or asleep for less than --min-asleep: a held row gets there by the idle stop alone. */
const stillWaking = ({ row, action }: Described) =>
	row.status === "awake" || action.reason.startsWith("asleep for less");

/** --hold: refuses the row's wakes, waits for the idle stop, moves once, and always ends the hold. */
async function moveHeld(id: string): Promise<number> {
	if (!holdMs) return move(id, await describe(id));
	const until = new Date(Date.now() + holdMs);
	if (!(await holdWakes(id, until))) {
		const refusal = "REFUSE (another hold is on, or the row is on a drive)";
		log(`  result    ${refusal}`);
		record({ id, result: refusal });
		return 2;
	}
	log(`hold      wakes refused until ${until.toISOString()}`);
	releaseHold = () =>
		releaseWakes(id, until).then(() => log("hold      released"));
	const stopWaiting = () => void releaseHold().finally(() => process.exit(130));
	for (const signal of SIGNALS) process.on(signal, stopWaiting);
	try {
		const deadline = Date.now() + HOLD_WAIT_MS;
		let described = await describe(id);
		while (stillWaking(described) && Date.now() < deadline) {
			await Bun.sleep(60_000);
			described = await describe(id);
		}
		for (const signal of SIGNALS) process.off(signal, stopWaiting);
		return await move(id, described);
	} finally {
		for (const signal of SIGNALS) process.off(signal, stopWaiting);
		await releaseHold();
	}
}

async function move(id: string, described: Described): Promise<number> {
	const { row, region, primaryRepository, digest, action, seen } = described;
	const line: Record<string, unknown> = { id };
	const done = (result: string, cleaned?: Cleaned) =>
		record({
			...line,
			result,
			seconds: Math.round(process.uptime()),
			cleanup: cleaned && cleanedLine(cleaned),
		});
	if (action.kind !== "MOVE") {
		done(`${action.kind} (${action.reason})`);
		return action.kind === "SKIP" ? 0 : 2;
	}
	if (!digest) {
		const refusal = "REFUSE (the saved box reports no image digest)";
		log(`  result    ${refusal}`);
		done(refusal);
		return 2;
	}
	const runId = newRunId();
	const run = new Run(runPrefix(row.id, runId));
	const name = (role: string) => `${run.prefix}${role}`;
	const nextBox = nextSandboxNameFor(row.id);
	const drive = flags.apply
		? run.extraDrive(sandboxWorkspaceDrive(nextBox))
		: name("drive");
	let verdict = "FAIL";
	let cleaning: Promise<Cleaned> | null = null;
	const finish = () => {
		cleaning ??= run.cleanUp().then((cleaned) => {
			log(`  cleanup   ${cleanedLine(cleaned)}`);
			return cleaned;
		});
		return cleaning;
	};
	for (const signal of SIGNALS) {
		process.on(signal, () => {
			log(`  ${signal.padEnd(9)} cleaning up`);
			void finish().then(async (cleaned) => {
				await releaseHold();
				log(`  result    ${verdict} (stopped by ${signal})`);
				done(`${verdict} (stopped by ${signal})`, cleaned);
				process.exit(cleaned.left.length ? 3 : 130);
			});
		});
	}

	const conf = (bundleSha: string, overlay: boolean) =>
		identity({
			bundleSha,
			organizationId: row.organizationId,
			repositoryUrl: `https://github.com/${primaryRepository?.fullName ?? "octocat/Hello-World"}`,
			branch: primaryRepository?.defaultBranch ?? row.baseBranch,
			overlay,
		});
	const agentsFor = async (sha: string) => {
		const drive = sandboxAgentToolsDrive(region, sha);
		return (await findDrive(drive)) ? drive : null;
	};
	try {
		log(
			`run ${runId}  ${flags.apply ? `--apply onto ${drive}` : "test run"}  base cache ${cache ? (cache.disabled ? "disabled" : "on") : "off"}`,
		);
		await run.make(() =>
			Drive.getOrCreate({
				...credentials(),
				name: drive,
				region: region as SandboxRegion,
			}),
		);
		const src = name("src");
		const facts = await run
			.make(() =>
				createScratch({
					name: src,
					runPrefix: run.prefix,
					golden: row.providerSandboxId,
					region,
					mounts: driveMount(drive),
				}),
			)
			.then(() => goldenFacts(src, []));
		const wakeBundle = await currentBundleSha();
		const wakeAgents = await agentsFor(wakeBundle);
		const base = async (sha: string, overlay: boolean) => ({
			region,
			agents: (await agentsFor(sha)) ?? wakeAgents,
			conf: conf(sha, overlay),
		});
		const plain = await base(wakeBundle, false);
		const script = await manifestScriptSha();
		const keyOf = (image: string) => ({
			digest: image,
			bundleSha: wakeBundle,
			agents: plain.agents,
			region,
			script,
		});
		const bootBase = (role: string, image?: string) =>
			manifestOf(
				run,
				name(role),
				image ? `${SANDBOX_IMAGE_NAME}@${image}` : SANDBOX_IMAGE_NAME,
				plain,
			);
		const cached = (role: string, image: string) =>
			cache
				? cache.get(keyOf(image), () => bootBase(role, image))
				: bootBase(role, image);
		const tag = cache ? await tagDigest(run, name("tag"), region) : null;
		const [today, old] = await Promise.all([
			tag ? cached("new", tag) : bootBase("new"),
			cached("base", digest),
		]);
		const moveResult = await moveOnto(
			src,
			old,
			today,
			facts,
			false,
			moveLimitMs,
		);
		const { moved, packages, dropped, accounts } = moveResult;
		Object.assign(line, {
			upperPaths: moved.diff.upperPaths,
			upper: moved.upper,
			upperBytes: moved.upperBytes,
			driveBytes: moved.driveBytes,
			conflicts: moved.diff.conflicts.length,
			bundleLinks: moved.diff.bundleLinks.length,
			droppedWithImage: moved.diff.droppedWithImage,
		});
		log(
			`  move      wake bundle ${wakeBundle.slice(0, 12)}  ${moved.seconds} s  ${moved.diff.upperPaths} paths  ${moved.diff.whiteouts} whiteouts  upper ${moved.upper} on fork and drive`,
		);
		log(`  not copied ${moved.diff.notCopied.join(" ")}`);
		log(`  home      re-copied ${moveResult.recopied}`);
		log(
			`  bundle links left to the image: ${moved.diff.bundleLinks.join(" ") || "none"}`,
		);
		const checks = await checkOnFork(run, {
			drive,
			chk: name("chk"),
			base: await base(wakeBundle, true),
			imageDigest: today.digest,
			facts: moveResult.facts,
			packages,
			dropped,
			accounts,
		});
		log(
			`  checks    ${checks.map((c) => `${c.name} ${c.pass ? "PASS" : "FAIL"} ${c.detail}`.trim()).join("  ")}`,
		);
		log(
			`  conflicts ${moved.diff.conflicts.length}  ${moved.diff.conflicts.join("  ")}`,
		);
		if (moved.diff.accountsMerged.length)
			log(`  accounts  merged ${moved.diff.accountsMerged.join(" ")}`);
		if (moved.diff.goldenTrees.length)
			log(`  trees     from the golden ${moved.diff.goldenTrees.join(" ")}`);
		line.checks = `${checks.filter((c) => c.pass).length}/${checks.length}`;
		line.failed = checks.filter((c) => !c.pass).map((c) => c.name);
		verdict = !checks.every((c) => c.pass)
			? "FAIL"
			: moved.diff.conflicts.length
				? "HOLD"
				: "PASS";
		if (verdict !== "PASS" || !flags.apply) {
			verdict += " (nothing changed)";
		} else {
			const now = await describe(id);
			const box = await findBox(row.providerSandboxId);
			let changed =
				now.action.kind !== "MOVE"
					? `${now.action.kind} ${now.action.reason}`
					: seen
						? changedSince(seen, box)
						: "the saved box is gone";
			if (!changed && box) {
				const tags = { ...box.tags };
				await box.update({
					tags: { ...tags, [SANDBOX_TAG_KEYS.movedAt]: String(Date.now()) },
				});
				const switched = await run.record(drive, () =>
					switchToDrive(row, { box: nextBox, drive }),
				);
				if (switched) nudge(row.organizationId, "cloud_workspaces");
				else {
					changed = "the row changed";
					await box.update({ tags });
				}
			}
			verdict = changed
				? `CHANGED meanwhile (${changed}), nothing changed`
				: `PASS, moved to ${nextBox} on ${drive}; ${row.providerSandboxId} is kept for a rollback`;
		}
	} catch (error) {
		log(
			`  error     ${String(error instanceof Error ? error.message : error).slice(0, 800)}`,
		);
		verdict = "FAIL";
	}
	const cleaned = await finish();
	log(`  result    ${verdict}`);
	done(verdict, cleaned);
	return exitCode(verdict, cleaned);
}

/**
 * Back onto the saved box this script tagged. Refuses once the workspace has booted on the drive,
 * unless --discard-drive-writes: those writes stay on the drive, which no row names after this, so
 * retention deletes it 7 days after the move. Nothing is written without --apply.
 */
async function revert(id: string): Promise<number> {
	const row = await db.query.cloudWorkspaces.findFirst({
		where: eq(cloudWorkspaces.id, id),
	});
	if (!row) throw new Error(`no cloud workspace ${id}`);
	const say = (result: string, code: number) => {
		log(`  result    ${result}`);
		record({ id, revert: result });
		return code;
	};
	log(
		`revert ${id.slice(0, 8)} "${row.name}"  ${row.status}  version ${row.version}  ${row.providerSandboxId}  ${row.workspaceDrive ?? "-"}`,
	);
	if (row.version < DRIVE_VERSION) return say("SKIP (not on a drive)", 0);
	if (row.status !== "asleep")
		return say(`REFUSE (${row.status}, not asleep)`, 2);
	if (row.workspaceDrive !== sandboxWorkspaceDrive(row.providerSandboxId)) {
		return say("REFUSE (this script did not make its drive)", 2);
	}
	const namePrefix = `ws-${id.replaceAll("-", "").slice(0, 16)}`;
	const listed = await (
		await Sandbox.list({ ...credentials(), namePrefix, sortBy: "name" })
	).toArray();
	const tagged = listed.filter((box) => box.tags?.[SANDBOX_TAG_KEYS.movedAt]);
	const saved =
		tagged.length === 1 ? await findBox(tagged[0]?.name ?? "") : null;
	if (tagged.length !== 1)
		return say(`REFUSE (${tagged.length} tagged saved boxes, not 1)`, 2);
	const problem = savedBoxProblem(
		saved && {
			status: saved.status,
			persistent: saved.persistent,
			snapshot: saved.currentSnapshotId,
			snapshotExpired: (await snapshotOf(saved)).expired,
		},
	);
	if (!saved || problem) return say(`REFUSE (${saved?.name}: ${problem})`, 2);
	const movedAt = new Date(Number(saved.tags?.[SANDBOX_TAG_KEYS.movedAt]));
	const [boots] = await db
		.select({ n: count() })
		.from(cloudWorkspaceBoots)
		.where(
			and(
				eq(cloudWorkspaceBoots.cloudWorkspaceId, id),
				gt(cloudWorkspaceBoots.startedAt, movedAt),
			),
		);
	// Boot rows exist only where billing is on; the drive's box exists once the drive has booted.
	const driveBox = (await findBox(row.providerSandboxId))?.name;
	if ((boots?.n || driveBox) && !flags["discard-drive-writes"]) {
		return say(
			`REFUSE (booted on the drive since the move: ${boots?.n ?? 0} boots, box ${driveBox ?? "none"}; --discard-drive-writes loses their writes)`,
			2,
		);
	}
	if (!flags.apply)
		return say(`REVERT to ${saved.name} (dry: pass --apply)`, 0);
	if (!(await switchBack(row, saved.name)))
		return say("CHANGED meanwhile, nothing changed", 1);
	const { [SANDBOX_TAG_KEYS.movedAt]: _, ...tags } = saved.tags ?? {};
	await saved.update({ tags });
	return say(
		`REVERTED to ${saved.name}, version 1; ${row.workspaceDrive} is no longer named and goes in 7 days`,
		0,
	);
}

const failed = (id: string, error: unknown) => {
	const message = String(error instanceof Error ? error.message : error);
	log(`${id.slice(0, 8)}  ERROR ${message.slice(0, 300)}`);
	record({ id, result: `ERROR (${message.slice(0, 300)})` });
	return 1;
};

retryDatabaseConnects();
log(await assertTargets(flags.project, flags.database));
const [id, ...more] = flags.workspace ?? [];
if (flags.plan) {
	let errors = 0;
	for (const each of flags.workspace ?? []) {
		await describe(each).catch((error) => {
			errors += failed(each, error);
		});
	}
	process.exit(errors ? 1 : 0);
}
if (!id || more.length) throw new Error("one --workspace per run");
if (flags.revert) process.exit(await revert(id));
const done = recorded(id);
if (done) {
	log(`${id.slice(0, 8)}  already in ${flags.results}: ${done}`);
	process.exit(done.startsWith("REFUSE") ? 2 : 0);
}
process.exit(await moveHeld(id).catch((error) => failed(id, error)));
