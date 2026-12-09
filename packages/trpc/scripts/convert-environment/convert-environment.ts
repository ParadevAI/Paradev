/**
 * Moves one environment from a saved box (a golden it forks) to a template drive.
 *
 *   --plan --environment ID ...   print the action per environment; makes nothing
 *   --environment ID              test run: convert a copy, boot it, check it, delete it all
 *   --environment ID --apply      the same, and record the drive when every check passes
 *   --environment ID --revert     restore the golden a conversion replaced, or set version 1
 *   --sweep                       delete scratch boxes and drives older than two hours
 *
 * Always: --project <Vercel project id> --database <Neon endpoint id>, checked before anything runs.
 * Env: the API's (DATABASE_URL, VERCEL_SANDBOX_TOKEN, VERCEL_SANDBOX_TEAM_ID, VERCEL_SANDBOX_PROJECT_ID, ...).
 */
import { parseArgs } from "node:util";
import { DRIVE_VERSION, FIRST_VERSION } from "@superset/db/schema";
import { sandboxTemplateDrive } from "@superset/shared/sandbox/contract";
import { getSandbox } from "../../src/lib/sandbox/vercel";
import { decideAction } from "./action";
import { assertProject, imageDigest } from "./box";
import { forkDrive, Refusal, testRun } from "./convert";
import { newRunId, runPrefix, SWEEP_AGE_MS } from "./names";
import {
	convertedFrom,
	loadEnvironment,
	recordConversion,
	revertToGolden,
	setVersion,
} from "./record";
import { type Cleaned, deleteScratch, Run } from "./scratch";

const { values: flags } = parseArgs({
	options: {
		plan: { type: "boolean" },
		apply: { type: "boolean" },
		revert: { type: "boolean" },
		sweep: { type: "boolean" },
		environment: { type: "string", multiple: true },
		project: { type: "string" },
		database: { type: "string" },
	},
	strict: true,
});

const log = (line: string) => console.log(line);
const short = (id: string) => id.slice(0, 8);
const cleanedLine = (cleaned: Cleaned) =>
	cleaned.left.length
		? `NOT CLEANED ${cleaned.total - cleaned.left.length}/${cleaned.total}: left ${cleaned.left.join(" ")}`
		: `CLEANED ${cleaned.total}/${cleaned.total}`;

async function assertTargets(): Promise<void> {
	if (!flags.project || !flags.database)
		throw new Error("--project and --database are required");
	const host = new URL(process.env.DATABASE_URL ?? "").hostname;
	const endpoint = host.split(".")[0]?.replace(/-pooler$/, "");
	if (endpoint !== flags.database)
		throw new Error(
			`DATABASE_URL is endpoint ${endpoint}, not ${flags.database}`,
		);
	log(
		`project ${flags.project} (${await assertProject(flags.project)})  database ${endpoint}`,
	);
}

async function describe(id: string) {
	const loaded = await loadEnvironment(id);
	const { environment } = loaded;
	const golden =
		environment.sourceKind === "fork"
			? await getSandbox(environment.sourceRef)
			: null;
	const action = decideAction({
		archived: environment.archivedAt !== null,
		version: environment.version,
		sourceKind: environment.sourceKind,
		sourceRef: environment.sourceRef,
		region: environment.region,
		liveTemplateOfGolden: loaded.liveTemplateOfGolden,
		goldenPresent:
			Boolean(golden?.currentSnapshotId) || golden?.status === "stopped",
	});
	return { ...loaded, golden, action };
}

async function plan(ids: string[]): Promise<number> {
	for (const id of ids) {
		const { environment: env, golden, action } = await describe(id);
		log(
			`${short(env.id)} "${env.name}"  ${env.region}  version ${env.version}  ${env.sourceRef}  image ${imageDigest(golden?.image)?.slice(7, 19) ?? "-"}  ${action.kind} (${action.reason})`,
		);
	}
	return 0;
}

async function revert(id: string): Promise<number> {
	const { environment: env } = await loadEnvironment(id);
	log(
		`revert ${short(env.id)} "${env.name}"  version ${env.version}  ${env.sourceRef}`,
	);
	const result = async (line: string, code: number) => {
		log(`  result    ${line}`);
		return code;
	};
	if (!env.sourceRef.startsWith("tpl-")) {
		if (env.version < DRIVE_VERSION)
			return result("SKIP (already version 1)", 0);
		return (await setVersion(env, FIRST_VERSION))
			? result("REVERTED to version 1 (source unchanged)", 0)
			: result("CHANGED meanwhile, nothing written", 1);
	}
	const from = await convertedFrom(env);
	if (!from)
		return result("REFUSE (this script did not make its template drive)", 2);
	if (!from.build || !(await getSandbox(from.golden))) {
		return result(`REFUSE (golden ${from.golden} is gone)`, 2);
	}
	return (await revertToGolden(env, from.build, from.golden))
		? result(`REVERTED to ${from.golden}, version 1`, 0)
		: result("CHANGED meanwhile, nothing written", 1);
}

async function convert(id: string): Promise<number> {
	const apply = Boolean(flags.apply);
	const runId = newRunId();
	const { environment: env, primaryRepository, action } = await describe(id);
	log(
		`run ${runId}  environment ${short(env.id)} "${env.name}"  ${env.region}  version ${env.version}${apply ? "  --apply" : ""}`,
	);
	const swept = await deleteScratch("conv-", SWEEP_AGE_MS);
	if (swept.total) log(`  sweep     older scratch: ${cleanedLine(swept)}`);
	log(`  action    ${action.kind} (${action.reason})`);
	if (action.kind === "SKIP" || action.kind === "REFUSE") {
		log(`  result    ${action.kind} (nothing made, nothing recorded)`);
		return action.kind === "SKIP" ? 0 : 2;
	}
	if (action.kind === "MARK") {
		if (!apply) {
			log("  result    MARK (test run: nothing recorded)");
			return 0;
		}
		const marked = await setVersion(env, DRIVE_VERSION);
		log(
			`  result    ${marked ? "MARKED version 2" : "CHANGED meanwhile, nothing written"}`,
		);
		return marked ? 0 : 1;
	}
	if (!primaryRepository) {
		log("  result    REFUSE (no primary repository for the check box)");
		return 2;
	}

	const run = new Run(runPrefix(env.id, runId));
	let reported: Promise<Cleaned> | null = null;
	const finish = () => {
		reported ??= run.cleanUp().then((cleaned) => {
			log(`  cleanup   ${cleanedLine(cleaned)}`);
			return cleaned;
		});
		return reported;
	};
	for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
		process.on(signal, () => {
			log(
				`  ${signal.padEnd(9)} ${reported ? "cleanup is already running" : "cleaning up"}`,
			);
			void finish().then((cleaned) =>
				process.exit(cleaned.left.length ? 3 : 130),
			);
		});
	}

	let verdict = "FAIL";
	let exitCode = 1;
	try {
		const result = await testRun({
			environment: env,
			run,
			repositoryUrl: `https://github.com/${primaryRepository.fullName}`,
			branch: primaryRepository.defaultBranch,
			log,
		});
		const { diff } = result.moved;
		log(
			`  move      ${result.moved.seconds} s  upper ${(result.moved.upperBytes / 1e6).toFixed(0)} MB  ${diff.upperPaths} paths  ${diff.whiteouts} whiteouts  ${diff.statusAdded} packages added to today's status`,
		);
		log(`  drive     ${(result.moved.driveBytes / 1e9).toFixed(2)} GB used`);
		log(
			`  checks    ${result.checks.map((check) => `${check.name} ${check.pass ? "PASS" : "FAIL"}${check.detail ? ` ${check.detail}` : ""}`).join("  ")}`,
		);
		log(`  conflicts ${diff.conflicts.length}  ${diff.conflicts.join("  ")}`);
		verdict = !result.checks.every((check) => check.pass)
			? "FAIL"
			: diff.conflicts.length
				? "HOLD"
				: "PASS";
		exitCode = verdict === "PASS" ? 0 : 1;
		if (!apply || verdict !== "PASS") {
			verdict += apply
				? " (nothing recorded)"
				: " (test run: nothing recorded)";
		} else {
			const buildId = crypto.randomUUID();
			const template = run.extraDrive(
				sandboxTemplateDrive(env.id, buildId, env.region),
			);
			await forkDrive(run, result.drive, template);
			const recorded = await run.record(template, () =>
				recordConversion({
					environment: env,
					buildId,
					runId,
					templateDrive: template,
				}),
			);
			verdict = recorded
				? `PASS, recorded: ${template} is the environment's, version ${Math.max(env.version, DRIVE_VERSION)}`
				: "CHANGED meanwhile, nothing recorded";
			if (!recorded) exitCode = 1;
		}
	} catch (error) {
		const message = String(
			error instanceof Error ? error.message : error,
		).slice(0, 1200);
		if (error instanceof Refusal) {
			verdict = `REFUSE (${message})`;
			exitCode = 2;
		} else {
			log(`  error     ${message}`);
		}
	} finally {
		if ((await finish()).left.length) exitCode = 3;
	}
	log(`  result    ${verdict}`);
	return exitCode;
}

async function main(): Promise<number> {
	await assertTargets();
	if (flags.sweep) {
		const cleaned = await deleteScratch("conv-", SWEEP_AGE_MS);
		log(`sweep     ${cleanedLine(cleaned)}`);
		return cleaned.left.length ? 3 : 0;
	}
	const ids = flags.environment ?? [];
	if (flags.plan) return plan(ids);
	const [id, ...more] = ids;
	if (!id || more.length) throw new Error("one --environment per run");
	return flags.revert ? revert(id) : convert(id);
}

process.exit(await main());
