/**
 * Moves one environment from a saved box (a golden it forks) to a template drive.
 *
 *   --environment ID           test run: convert a copy, boot it, check it, delete it all
 *   --environment ID --apply   the same, and record the drive when every check passes
 *   --environment ID --revert  restore the golden this script's conversion replaced
 *   --sweep                    delete scratch boxes and drives older than three hours
 *
 * Always: --project <Vercel project id> --database <Neon endpoint id>, checked before anything runs.
 */
import { parseArgs } from "node:util";
import { DRIVE_VERSION, FIRST_VERSION } from "@superset/db/schema";
import { sandboxTemplateDrive } from "@superset/shared/sandbox/contract";
import { restoreGolden } from "../../src/lib/sandbox/environment-build";
import { regionHasDrives } from "../../src/lib/sandbox/overlay-root";
import { getSandbox } from "../../src/lib/sandbox/vercel";
import { decideAction } from "./action";
import { assertTargets } from "./box";
import { forkDrive, Refusal, testRun } from "./convert";
import { newRunId, runPrefix, SWEEP_AGE_MS } from "./names";
import { retryDatabaseConnects } from "./network";
import {
	convertedFrom,
	loadEnvironment,
	recordConversion,
	recordImageVersion,
	revertImageVersion,
} from "./record";
import {
	type Cleaned,
	cleanedLine,
	deleteScratch,
	exitCode,
	Run,
} from "./scratch";

const { values: flags } = parseArgs({
	options: {
		apply: { type: "boolean" },
		revert: { type: "boolean" },
		sweep: { type: "boolean" },
		environment: { type: "string" },
		project: { type: "string" },
		database: { type: "string" },
	},
	strict: true,
});

const log = (line: string) => console.log(line);
const result = (line: string, code: number) => {
	log(`  result    ${line}`);
	return code;
};

async function revert(id: string): Promise<number> {
	const { environment: env } = await loadEnvironment(id);
	log(
		`revert ${id.slice(0, 8)} "${env.name}"  version ${env.version}  ${env.sourceRef}`,
	);
	if (env.sourceKind === "image") {
		if (env.version < DRIVE_VERSION)
			return result("SKIP (already version 1)", 0);
		const reverted = await revertImageVersion(env);
		if (reverted === "not ours")
			return result("REFUSE (this script did not change its version)", 2);
		if (reverted === "build running")
			return result("REFUSE (a build is running)", 2);
		return reverted === "reverted"
			? result("REVERTED to version 1", 0)
			: result("CHANGED meanwhile, nothing written", 1);
	}
	if (!env.sourceRef.startsWith("tpl-")) {
		return result("SKIP (not on a template drive)", 0);
	}
	const from = await convertedFrom(env);
	if (!from)
		return result("REFUSE (this script did not make its template drive)", 2);
	if (!from.build || !(await getSandbox(from.golden))) {
		return result(`REFUSE (golden ${from.golden} is gone)`, 2);
	}
	const restored = await restoreGolden({
		build: from.build,
		goldenRef: from.golden,
		previousSourceRef: env.sourceRef,
		version: FIRST_VERSION,
	});
	return restored
		? result(`REVERTED to ${from.golden}, version 1`, 0)
		: result("CHANGED meanwhile, nothing written", 1);
}

async function convert(id: string, apply: boolean): Promise<number> {
	const runId = newRunId();
	const {
		environment: env,
		liveTemplateOfGolden,
		anyLiveTemplate,
		buildRunning,
		primaryRepository,
	} = await loadEnvironment(id);
	log(
		`run ${runId}  environment ${id.slice(0, 8)} "${env.name}"  ${env.region}  version ${env.version}${apply ? "  --apply" : ""}`,
	);
	const swept = await deleteScratch("conv-", SWEEP_AGE_MS);
	if (swept.total) log(`  sweep     older scratch: ${cleanedLine(swept)}`);
	const golden =
		env.sourceKind === "fork" ? await getSandbox(env.sourceRef) : null;
	const action = decideAction({
		archived: env.archivedAt !== null,
		sourceKind: env.sourceKind,
		sourceRef: env.sourceRef,
		version: env.version,
		region: env.region,
		regionHasDrives: await regionHasDrives(env.region),
		liveTemplateOfGolden,
		buildRunning,
		anyLiveTemplate,
		goldenPresent:
			Boolean(golden?.currentSnapshotId) || golden?.status === "stopped",
	});
	log(`  action    ${action.kind} (${action.reason})`);
	if (action.kind === "VERSION") {
		if (!apply) return result("PASS (test run: nothing recorded)", 0);
		return (await recordImageVersion({ environment: env, runId }))
			? result(`PASS, recorded: version ${DRIVE_VERSION}, no box`, 0)
			: result("CHANGED meanwhile, nothing recorded", 1);
	}
	if (action.kind !== "CONVERT") {
		const code = action.kind === "SKIP" ? 0 : 2;
		return result(`${action.kind} (nothing made, nothing recorded)`, code);
	}
	const run = new Run(runPrefix(env.id, runId));
	let verdict = "FAIL";
	let stoppedBy: string | null = null;
	let reported = false;
	const report = () => {
		if (reported) return;
		reported = true;
		const stopped = !stoppedBy
			? verdict
			: verdict.endsWith(")")
				? `${verdict.slice(0, -1)}, stopped by ${stoppedBy})`
				: `${verdict} (stopped by ${stoppedBy})`;
		log(`  result    ${stopped}`);
	};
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
			stoppedBy ??= signal;
			log(
				`  ${signal.padEnd(9)} ${cleaning ? "cleanup is already running" : "cleaning up"}`,
			);
			void finish().then((cleaned) => {
				report();
				process.exit(cleaned.left.length ? 3 : 130);
			});
		});
	}

	try {
		const { moved, checks, drive } = await testRun({
			environment: env,
			run,
			repositoryUrl: primaryRepository
				? `https://github.com/${primaryRepository.fullName}`
				: null,
			branch: primaryRepository?.defaultBranch ?? "main",
			log,
		});
		const { diff } = moved;
		log(
			`  move      ${moved.seconds} s  upper ${(moved.upperBytes / 1e6).toFixed(0)} MB  ${diff.upperPaths} paths  ${diff.whiteouts} whiteouts  ${diff.statusFromGolden} packages from the golden`,
		);
		log(`  drive     ${(moved.driveBytes / 1e9).toFixed(2)} GB used`);
		log(
			`  checks    ${checks.map((check) => `${check.name} ${check.pass ? "PASS" : "FAIL"} ${check.detail}`.trim()).join("  ")}`,
		);
		log(`  conflicts ${diff.conflicts.length}  ${diff.conflicts.join("  ")}`);
		if (diff.accountsMerged.length)
			log(`  accounts  merged ${diff.accountsMerged.join(" ")}`);
		if (diff.goldenTrees.length)
			log(`  trees     from the golden ${diff.goldenTrees.join(" ")}`);
		verdict = !checks.every((check) => check.pass)
			? "FAIL"
			: diff.conflicts.length
				? "HOLD"
				: "PASS";
		if (verdict === "PASS" && apply) {
			verdict += " (nothing recorded)";
			const buildId = crypto.randomUUID();
			const template = run.extraDrive(
				sandboxTemplateDrive(env.id, buildId, env.region),
			);
			log(`  template  ${template}`);
			await forkDrive(run, drive, template);
			await run.record(template, async () => {
				const ok = await recordConversion({
					environment: env,
					buildId,
					runId,
					templateDrive: template,
				});
				verdict = ok
					? `PASS, recorded: ${template} is the environment's, version ${Math.max(env.version, DRIVE_VERSION)}`
					: "CHANGED meanwhile, nothing recorded";
				return ok;
			});
		} else {
			verdict += apply
				? " (nothing recorded)"
				: " (test run: nothing recorded)";
		}
	} catch (error) {
		const message = (
			error instanceof Error ? error.message : String(error)
		).slice(0, 1200);
		if (error instanceof Refusal) verdict = `REFUSE (${message})`;
		else if (!stoppedBy) {
			log(`  error     ${message}`);
			verdict = "FAIL";
		}
	}
	const cleaned = await finish();
	report();
	if (stoppedBy && !cleaned.left.length) return 130;
	return exitCode(verdict, cleaned);
}

async function main(): Promise<number> {
	if (
		(flags.revert && flags.apply) ||
		(flags.sweep && (flags.environment || flags.apply || flags.revert))
	) {
		throw new Error("--revert takes no --apply, and --sweep no other flag");
	}
	retryDatabaseConnects();
	log(await assertTargets(flags.project, flags.database));
	if (flags.sweep) {
		const cleaned = await deleteScratch("conv-", SWEEP_AGE_MS);
		log(`sweep     ${cleanedLine(cleaned)}`);
		return cleaned.left.length ? 3 : 0;
	}
	if (!flags.environment) throw new Error("--environment is required");
	return flags.revert
		? revert(flags.environment)
		: convert(flags.environment, Boolean(flags.apply));
}

process.exit(await main());
