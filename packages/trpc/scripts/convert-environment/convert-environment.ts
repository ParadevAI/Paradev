/**
 * Moves one environment from a saved box (a golden it forks) to a template drive.
 *
 *   --environment ID           test run: convert a copy, boot it, check it, delete it all
 *   --environment ID --apply   the same, and record the drive when every check passes
 *   --environment ID --revert  restore the golden a conversion replaced, or set version 1
 *   --sweep                    delete scratch boxes and drives older than two hours
 *
 * Always: --project <Vercel project id> --database <Neon endpoint id>, checked before anything runs.
 */
import { parseArgs } from "node:util";
import { DRIVE_VERSION, FIRST_VERSION } from "@superset/db/schema";
import { sandboxTemplateDrive } from "@superset/shared/sandbox/contract";
import { restoreGolden } from "../../src/lib/sandbox/environment-build";
import { getSandbox } from "../../src/lib/sandbox/vercel";
import { decideAction } from "./action";
import { assertProject } from "./box";
import { forkDrive, Refusal, testRun } from "./convert";
import { newRunId, runPrefix, SWEEP_AGE_MS } from "./names";
import {
	convertedFrom,
	loadEnvironment,
	recordConversion,
	setVersion,
} from "./record";
import { type Cleaned, deleteScratch, Run } from "./scratch";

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
const cleanedLine = ({ total, left }: Cleaned) =>
	left.length
		? `NOT CLEANED ${total - left.length}/${total}: left ${left.join(" ")}`
		: `CLEANED ${total}/${total}`;

async function assertTargets(): Promise<void> {
	if (!flags.project || !flags.database) {
		throw new Error("--project and --database are required");
	}
	const host = new URL(process.env.DATABASE_URL ?? "").hostname;
	const endpoint = host.split(".")[0]?.replace(/-pooler$/, "");
	if (endpoint !== flags.database) {
		throw new Error(
			`DATABASE_URL is endpoint ${endpoint}, not ${flags.database}`,
		);
	}
	log(
		`project ${flags.project} (${await assertProject(flags.project)})  database ${endpoint}`,
	);
}

async function revert(id: string): Promise<number> {
	const { environment: env } = await loadEnvironment(id);
	log(
		`revert ${id.slice(0, 8)} "${env.name}"  version ${env.version}  ${env.sourceRef}`,
	);
	const written = (ok: boolean, line: string) =>
		ok ? result(line, 0) : result("CHANGED meanwhile, nothing written", 1);
	if (!env.sourceRef.startsWith("tpl-")) {
		if (env.version < DRIVE_VERSION)
			return result("SKIP (already version 1)", 0);
		return written(
			await setVersion(env, FIRST_VERSION),
			"REVERTED to version 1 (source unchanged)",
		);
	}
	const from = await convertedFrom(env);
	if (!from)
		return result("REFUSE (this script did not make its template drive)", 2);
	if (!from.build || !(await getSandbox(from.golden))) {
		return result(`REFUSE (golden ${from.golden} is gone)`, 2);
	}
	return written(
		await restoreGolden({
			build: from.build,
			goldenRef: from.golden,
			previousSourceRef: env.sourceRef,
			version: FIRST_VERSION,
		}),
		`REVERTED to ${from.golden}, version 1`,
	);
}

async function convert(id: string, apply: boolean): Promise<number> {
	const runId = newRunId();
	const {
		environment: env,
		liveTemplateOfGolden,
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
		version: env.version,
		sourceKind: env.sourceKind,
		sourceRef: env.sourceRef,
		region: env.region,
		liveTemplateOfGolden,
		goldenPresent:
			Boolean(golden?.currentSnapshotId) || golden?.status === "stopped",
	});
	log(`  action    ${action.kind} (${action.reason})`);
	if (action.kind === "SKIP")
		return result("SKIP (nothing made, nothing recorded)", 0);
	if (action.kind === "REFUSE") {
		return result("REFUSE (nothing made, nothing recorded)", 2);
	}
	if (action.kind === "MARK") {
		if (!apply) return result("MARK (test run: nothing recorded)", 0);
		return (await setVersion(env, DRIVE_VERSION))
			? result("MARKED version 2", 0)
			: result("CHANGED meanwhile, nothing written", 1);
	}
	if (!primaryRepository) {
		return result("REFUSE (no primary repository for the check box)", 2);
	}

	const run = new Run(runPrefix(env.id, runId));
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
			log(
				`  ${signal.padEnd(9)} ${cleaning ? "cleanup is already running" : "cleaning up"}`,
			);
			void finish().then((cleaned) =>
				process.exit(cleaned.left.length ? 3 : 130),
			);
		});
	}

	let verdict = "FAIL";
	try {
		const { moved, checks, drive } = await testRun({
			environment: env,
			run,
			repositoryUrl: `https://github.com/${primaryRepository.fullName}`,
			branch: primaryRepository.defaultBranch,
			log,
		});
		const { diff } = moved;
		log(
			`  move      ${moved.seconds} s  upper ${(moved.upperBytes / 1e6).toFixed(0)} MB  ${diff.upperPaths} paths  ${diff.whiteouts} whiteouts  ${diff.statusAdded} packages added to today's status`,
		);
		log(`  drive     ${(moved.driveBytes / 1e9).toFixed(2)} GB used`);
		log(
			`  checks    ${checks.map((check) => `${check.name} ${check.pass ? "PASS" : "FAIL"} ${check.detail}`.trim()).join("  ")}`,
		);
		log(`  conflicts ${diff.conflicts.length}  ${diff.conflicts.join("  ")}`);
		verdict = !checks.every((check) => check.pass)
			? "FAIL"
			: diff.conflicts.length
				? "HOLD"
				: "PASS";
		if (verdict === "PASS" && apply) {
			const buildId = crypto.randomUUID();
			const template = run.extraDrive(
				sandboxTemplateDrive(env.id, buildId, env.region),
			);
			await forkDrive(run, drive, template);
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
		else {
			log(`  error     ${message}`);
			verdict = "FAIL (nothing recorded)";
		}
	}
	const { left } = await finish();
	log(`  result    ${verdict}`);
	if (left.length) return 3;
	return verdict.startsWith("REFUSE") ? 2 : verdict.startsWith("PASS") ? 0 : 1;
}

async function main(): Promise<number> {
	await assertTargets();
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
