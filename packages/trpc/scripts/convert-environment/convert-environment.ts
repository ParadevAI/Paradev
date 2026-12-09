/**
 * Moves one environment from saved boxes (version 1) to a template drive (version 2).
 *
 *   --plan (--environment ID ... | --org ID)   print the action per environment; makes nothing
 *   --environment ID                           test run: convert a copy, boot it, check it, delete it all
 *   --environment ID --apply                   the same, and record the drive when every check passes
 *   --environment ID --revert                  restore the kept golden and set version 1
 *   --sweep [--min-age MINUTES]                delete scratch boxes and drives older than that (120)
 *   --refill                                   run the 0220 version fill again, once after the API deploy
 *
 * Always: --project <Vercel project id> --database <DATABASE_URL host prefix>, checked before anything runs.
 * Env: the API's (DATABASE_URL, VERCEL_SANDBOX_TOKEN, VERCEL_SANDBOX_TEAM_ID, VERCEL_SANDBOX_PROJECT_ID, ...).
 */
import { parseArgs } from "node:util";
import { decideAction } from "./action";
import { assertProject, findBox, imageDigest } from "./box";
import { testRun } from "./convert";
import { newRunId } from "./names";
import {
	environmentsOfOrganization,
	keptGolden,
	loadEnvironment,
	markDriveVersion,
	recordConversion,
	refillVersions,
	revertToGolden,
	unmarkNeverBuilt,
} from "./record";
import { gigabytes } from "./report";
import { type Cleaned, Scratch, sweep } from "./scratch";

const { values: flags } = parseArgs({
	options: {
		plan: { type: "boolean" },
		apply: { type: "boolean" },
		revert: { type: "boolean" },
		sweep: { type: "boolean" },
		refill: { type: "boolean" },
		environment: { type: "string", multiple: true },
		org: { type: "string" },
		project: { type: "string" },
		database: { type: "string" },
		"min-age": { type: "string" },
		"max-frozen": { type: "string" },
	},
	strict: true,
});

const SWEEP_AGE_MS = 2 * 60 * 60 * 1000;
const log = (line: string) => console.log(line);
const short = (id: string) => id.slice(0, 8);
const cleanedLine = (cleaned: Cleaned) =>
	cleaned.left.length
		? `NOT CLEANED ${cleaned.cleaned}/${cleaned.total}: left ${cleaned.left.join(" ")}`
		: `CLEANED ${cleaned.cleaned}/${cleaned.total}`;

async function assertTargets(): Promise<void> {
	if (!flags.project || !flags.database) {
		throw new Error("--project and --database are required");
	}
	const host = new URL(process.env.DATABASE_URL ?? "").hostname;
	if (!host.startsWith(flags.database)) {
		throw new Error(`DATABASE_URL host is ${host}, not ${flags.database}`);
	}
	const name = await assertProject(flags.project);
	log(`project ${flags.project} (${name})  database ${host}`);
}

async function describe(id: string) {
	const loaded = await loadEnvironment(id);
	const { environment } = loaded;
	const golden =
		environment.sourceKind === "fork"
			? await findBox(environment.sourceRef)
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

async function plan(): Promise<number> {
	const ids = flags.org
		? await environmentsOfOrganization(flags.org)
		: (flags.environment ?? []);
	for (const id of ids) {
		const { environment: env, golden, action } = await describe(id);
		log(
			`${short(env.id)} "${env.name}"  org ${short(env.organizationId)}  ${env.region}  version ${env.version}  ${env.sourceRef}  image ${imageDigest(golden?.image)?.slice(7, 19) ?? "-"}  ${action.kind} (${action.reason})`,
		);
	}
	return 0;
}

async function revert(id: string): Promise<number> {
	const { environment: env } = await loadEnvironment(id);
	log(
		`revert ${short(env.id)} "${env.name}"  version ${env.version}  ${env.sourceRef}`,
	);
	if (env.version < 2) {
		log("  result    SKIP (already version 1)");
		return 0;
	}
	if (env.sourceKind === "image") {
		const done = await unmarkNeverBuilt(env);
		log(
			`  result    ${done ? "REVERTED to version 1 (never built)" : "CHANGED meanwhile, nothing written"}`,
		);
		return done ? 0 : 1;
	}
	const build = await keptGolden(env.id);
	if (!build?.goldenRef || !(await findBox(build.goldenRef))) {
		log(
			`  result    REFUSE (no kept golden to restore${build?.goldenRef ? `: ${build.goldenRef} is gone` : ""})`,
		);
		return 2;
	}
	const done = await revertToGolden(env, build);
	log(
		`  result    ${done ? `REVERTED to ${build.goldenRef}, version 1` : "CHANGED meanwhile, nothing written"}`,
	);
	return done ? 0 : 1;
}

async function convert(id: string): Promise<number> {
	const apply = Boolean(flags.apply);
	const maxFrozen = Number(flags["max-frozen"] ?? 50);
	const runId = newRunId();
	const { environment: env, primaryRepository, action } = await describe(id);
	log(
		`run ${runId}  environment ${short(env.id)} "${env.name}"  org ${short(env.organizationId)}  ${env.region}  version ${env.version}${apply ? "  --apply" : ""}`,
	);
	const swept = await sweep(SWEEP_AGE_MS);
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
		const marked = await markDriveVersion(env);
		log(
			`  result    ${marked ? "MARKED version 2" : "CHANGED meanwhile, nothing written"}`,
		);
		return marked ? 0 : 1;
	}
	if (!primaryRepository) {
		log("  result    REFUSE (no primary repository for the check box)");
		return 2;
	}

	const scratch = new Scratch();
	const onSignal = (signal: string) => {
		log(`  ${signal.padEnd(9)} cleaning up`);
		void scratch.cleanUp().then((cleaned) => {
			log(`  cleanup   ${cleanedLine(cleaned)}`);
			process.exit(130);
		});
	};
	process.once("SIGINT", () => onSignal("SIGINT"));
	process.once("SIGTERM", () => onSignal("SIGTERM"));

	const buildId = apply ? crypto.randomUUID() : null;
	let verdict = "FAIL";
	let exitCode = 1;
	try {
		const result = await testRun({
			environment: env,
			runId,
			buildId,
			scratch,
			repositoryUrl: `https://github.com/${primaryRepository.fullName}`,
			branch: primaryRepository.defaultBranch,
			log,
		});
		const { move } = result;
		log(
			`  move      ${result.mode} rule  folders ${move.foldersSeconds} s (${gigabytes(move.foldersBytes)})  diff ${move.diffSeconds} s  upper ${move.upperSeconds} s  total ${move.totalSeconds} s`,
		);
		log(
			`  drive     ${result.templateDrive}  ${gigabytes(move.driveUsed)} used  upper ${(move.upperBytes / 1e6).toFixed(0)} MB  ${move.upperPaths} paths  ${move.whiteouts} whiteouts  ${move.bundleOwned} bundle-owned left out`,
		);
		log(
			`  checks    ${result.checks.map((check) => `${check.name} ${check.pass ? "PASS" : "FAIL"}${check.detail ? ` ${check.detail}` : ""}`).join("  ")}`,
		);
		log(`  conflicts ${move.conflicts.length}  ${move.conflicts.join("  ")}`);
		log(
			`  frozen    ${move.frozen}${move.frozen > maxFrozen ? ` (over ${maxFrozen})` : ""}`,
		);
		const passed = result.checks.every((check) => check.pass);
		verdict = !passed ? "FAIL" : move.frozen > maxFrozen ? "HOLD" : "PASS";
		exitCode = verdict === "PASS" ? 0 : 1;
		if (apply && verdict === "PASS") {
			if (
				await recordConversion({
					environment: env,
					buildId: buildId as string,
					templateDrive: result.templateDrive,
				})
			) {
				scratch.keep(result.templateDrive);
				verdict = `PASS, recorded: ${result.templateDrive} is the environment's, version 2`;
			} else {
				verdict = "CHANGED meanwhile, nothing recorded";
				exitCode = 1;
			}
		} else if (!apply) {
			verdict += " (test run: nothing recorded)";
		}
	} catch (error) {
		log(
			`  error     ${String(error instanceof Error ? error.message : error).slice(0, 1200)}`,
		);
	} finally {
		const cleaned = await scratch.cleanUp();
		log(`  cleanup   ${cleanedLine(cleaned)}`);
		if (cleaned.left.length) exitCode = 3;
	}
	log(`  result    ${verdict}`);
	return exitCode;
}

async function main(): Promise<number> {
	await assertTargets();
	if (flags.sweep) {
		const minAge = Number(flags["min-age"] ?? 120) * 60 * 1000;
		const cleaned = await sweep(minAge);
		log(`sweep     ${cleanedLine(cleaned)}`);
		return cleaned.left.length ? 3 : 0;
	}
	if (flags.refill) {
		const [workspaces, environments] = await refillVersions();
		log(
			`refill    version 2: ${workspaces} workspaces, ${environments} environments`,
		);
		return 0;
	}
	if (flags.plan) return plan();
	const [id, ...more] = flags.environment ?? [];
	if (!id || more.length) throw new Error("one --environment per run");
	return flags.revert ? revert(id) : convert(id);
}

process.exit(await main());
