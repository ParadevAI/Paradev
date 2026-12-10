/**
 * Moves an asleep saved-box workspace onto a workspace drive, from a fork of the box's last
 * snapshot: the box is never resumed and is kept, tagged, as the rollback. Run by hand only:
 * --project <Vercel project id> --database <Neon endpoint id> --workspace ID [--plan | --apply]
 * [--results FILE]
 */
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { db } from "@superset/db/client";
import {
	cloudWorkspaces,
	DRIVE_VERSION,
	FIRST_VERSION,
} from "@superset/db/schema";
import { SANDBOX_IMAGE_NAME } from "@superset/shared/constants";
import {
	SANDBOX_TAG_KEYS,
	sandboxAgentToolsDrive,
	sandboxWorkspaceDrive,
} from "@superset/shared/sandbox/contract";
import { Drive } from "@vercel/sandbox";
import { and, eq, isNull } from "drizzle-orm";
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
	mustRun,
} from "./box";
import { checkOnFork, goldenFacts, manifestOf, moveOnto } from "./convert";
import { newRunId, runPrefix } from "./names";
import { loadEnvironment } from "./record";
import { type Cleaned, cleanedLine, exitCode, Run } from "./scratch";
import { decideWorkspaceAction } from "./workspace-action";

const { values: flags } = parseArgs({
	options: {
		workspace: { type: "string", multiple: true },
		plan: { type: "boolean" },
		apply: { type: "boolean" },
		project: { type: "string" },
		database: { type: "string" },
		results: { type: "string" },
	},
	strict: true,
});
const log = (line: string) => console.log(line);

/** One JSON line per workspace; a move skips a workspace already in the file, so a batch resumes. */
const record = (fields: Record<string, unknown>) => {
	if (!flags.results) return;
	const line = { at: new Date().toISOString(), ...fields };
	appendFileSync(flags.results, `${JSON.stringify(line)}\n`);
};
const recorded = (id: string) =>
	!!flags.results &&
	existsSync(flags.results) &&
	readFileSync(flags.results, "utf8").includes(`"id":"${id}"`);

async function describe(id: string) {
	const row = await db.query.cloudWorkspaces.findFirst({
		where: eq(cloudWorkspaces.id, id),
	});
	if (!row) throw new Error(`no cloud workspace ${id}`);
	const { environment, primaryRepository } = await loadEnvironment(
		row.environmentId,
	);
	const box = await findBox(row.providerSandboxId);
	const action = decideWorkspaceAction({
		...row,
		region: environment.region,
		environmentArchived: environment.archivedAt !== null,
		box: box && {
			status: box.status,
			persistent: box.persistent,
			asleepMs: Date.now() - box.updatedAt.getTime(),
		},
	});
	const digest = imageDigest(box?.image);
	if (flags.plan) record({ id, plan: action.kind, reason: action.reason });
	log(
		`${row.id.slice(0, 8)} "${row.name}"  ${environment.region}  ${row.status}  ${row.providerSandboxId}  image ${digest?.slice(7, 19) ?? "-"}  ${action.kind} (${action.reason})`,
	);
	return {
		row,
		region: environment.region,
		primaryRepository,
		digest,
		action,
	};
}

/**
 * Points the row at the drive only while it is still the asleep saved-box row
 * read at the start. A wake that resumes the saved box after this records
 * nothing: its write is conditional on the box the row names.
 */
async function switchToDrive(
	row: typeof cloudWorkspaces.$inferSelect,
	next: { box: string; drive: string },
): Promise<boolean> {
	const moved = await db
		.update(cloudWorkspaces)
		.set({
			providerSandboxId: next.box,
			workspaceDrive: next.drive,
			version: DRIVE_VERSION,
		})
		.where(
			and(
				eq(cloudWorkspaces.id, row.id),
				eq(cloudWorkspaces.status, "asleep"),
				eq(cloudWorkspaces.providerSandboxId, row.providerSandboxId),
				eq(cloudWorkspaces.version, FIRST_VERSION),
				isNull(cloudWorkspaces.workspaceDrive),
				row.sandboxSessionId === null
					? isNull(cloudWorkspaces.sandboxSessionId)
					: eq(cloudWorkspaces.sandboxSessionId, row.sandboxSessionId),
			),
		)
		.returning({ id: cloudWorkspaces.id });
	return moved.length > 0;
}

async function move(id: string): Promise<number> {
	const { row, region, primaryRepository, digest, action } = await describe(id);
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
		return 0;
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
	for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
		process.on(signal, () => {
			log(`  ${signal.padEnd(9)} cleaning up`);
			void finish().then((cleaned) => {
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
		log(`run ${runId}  ${flags.apply ? `--apply onto ${drive}` : "test run"}`);
		await run.make(() =>
			Drive.getOrCreate({
				...credentials(),
				name: drive,
				region: region as "sfo1",
			}),
		);
		const src = name("src");
		const facts = await run
			.make(() =>
				createScratch({
					name: src,
					golden: row.providerSandboxId,
					region,
					mounts: driveMount(drive),
				}),
			)
			.then(() => goldenFacts(src, []));
		// The box's own last bundle, not the environment's pin: its rootfs and CLI links came from it.
		const boxBundle = (
			await mustRun(src, "cat /opt/superset/bundle/current.bundle-hash")
		).trim();
		const wakeBundle = await currentBundleSha();
		const wakeAgents = await agentsFor(wakeBundle);
		const base = async (sha: string, overlay: boolean) => ({
			region,
			agents: (await agentsFor(sha)) ?? wakeAgents,
			conf: conf(sha, overlay),
		});
		const [today, old] = await Promise.all([
			manifestOf(
				run,
				name("new"),
				SANDBOX_IMAGE_NAME,
				await base(wakeBundle, false),
			),
			manifestOf(
				run,
				name("base"),
				`${SANDBOX_IMAGE_NAME}@${digest}`,
				await base(boxBundle, false),
			),
		]);
		const { moved, packages } = await moveOnto(src, old, today, false);
		Object.assign(line, {
			upperPaths: moved.diff.upperPaths,
			upperBytes: moved.upperBytes,
			driveBytes: moved.driveBytes,
			conflicts: moved.diff.conflicts.length,
		});
		log(
			`  move      box bundle ${boxBundle.slice(0, 12)}  wake bundle ${wakeBundle.slice(0, 12)}  ${moved.seconds} s  ${moved.diff.upperPaths} paths  ${moved.diff.whiteouts} whiteouts`,
		);
		const checks = await checkOnFork(run, {
			drive,
			chk: name("chk"),
			base: await base(wakeBundle, true),
			facts,
			packages,
		});
		log(
			`  checks    ${checks.map((c) => `${c.name} ${c.pass ? "PASS" : "FAIL"} ${c.detail}`.trim()).join("  ")}`,
		);
		log(
			`  conflicts ${moved.diff.conflicts.length}  ${moved.diff.conflicts.join("  ")}`,
		);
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
			const box = await findBox(row.providerSandboxId);
			if (!box) throw new Error("the saved box is gone");
			const tags = { ...box.tags };
			await box.update({
				tags: { ...tags, [SANDBOX_TAG_KEYS.movedAt]: String(Date.now()) },
			});
			const switched = await run.record(drive, () =>
				switchToDrive(row, { box: nextBox, drive }),
			);
			if (!switched) await box.update({ tags });
			verdict = switched
				? `PASS, moved to ${nextBox} on ${drive}; ${row.providerSandboxId} is kept for a rollback`
				: "CHANGED meanwhile, nothing changed";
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

const failed = (id: string, error: unknown) => {
	const message = String(error instanceof Error ? error.message : error);
	log(`${id.slice(0, 8)}  ERROR ${message.slice(0, 300)}`);
	record({ id, result: `ERROR (${message.slice(0, 300)})` });
	return 1;
};

log(await assertTargets(flags.project, flags.database));
const [id, ...more] = flags.workspace ?? [];
if (flags.plan) {
	for (const each of flags.workspace ?? []) {
		await describe(each).catch((error) => failed(each, error));
	}
	process.exit(0);
}
if (!id || more.length) throw new Error("one --workspace per run");
if (recorded(id)) {
	log(`${id.slice(0, 8)}  already in ${flags.results}`);
	process.exit(0);
}
process.exit(await move(id).catch((error) => failed(id, error)));
