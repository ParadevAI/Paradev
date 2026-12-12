import * as Sentry from "@sentry/core";
import { DRIVE_VERSION, FIRST_VERSION } from "@superset/db/schema";
import { sandboxAgentToolsDrive } from "@superset/shared/sandbox/contract";
import { currentBundleSha } from "../../router/environment/current-bundle";
import { findDrive } from "./vercel";

const DRIVE_LOOKUP_TIMEOUT_MS = 3_000;

type AgentsDriveLookup = "found" | "missing" | "unknown";

async function lookUpTodaysAgentsDrive(
	region: string,
	timeoutMs: number,
): Promise<AgentsDriveLookup> {
	const signal = AbortSignal.timeout(timeoutMs);
	const timedOut = new Promise<never>((_, reject) =>
		signal.addEventListener("abort", () => reject(signal.reason), {
			once: true,
		}),
	);
	try {
		const drive = await Promise.race([
			currentBundleSha().then((sha) =>
				findDrive(sandboxAgentToolsDrive(region, sha), signal),
			),
			timedOut,
		]);
		return drive ? "found" : "missing";
	} catch (error) {
		Sentry.captureException(error, { tags: { region } });
		return "unknown";
	}
}

/**
 * A region has drives once the release published its agents drive for today's
 * bundle; template and workspace drives are made in the environment's region.
 */
export async function regionHasDrives(
	region: string,
	timeoutMs = DRIVE_LOOKUP_TIMEOUT_MS,
): Promise<boolean> {
	return (await lookUpTodaysAgentsDrive(region, timeoutMs)) === "found";
}

/**
 * The version a new environment records. Every boot of a drive workspace
 * mounts today's agents drive, so 2 needs that drive now, not an older one.
 */
export async function newEnvironmentVersion(
	region: string,
	{
		timeoutMs = DRIVE_LOOKUP_TIMEOUT_MS,
		warn = console.warn,
	}: { timeoutMs?: number; warn?: (line: string) => void } = {},
): Promise<number> {
	const lookup = await lookUpTodaysAgentsDrive(region, timeoutMs);
	if (lookup === "found") return DRIVE_VERSION;
	warn(
		lookup === "missing"
			? `[environment] ${region} has no agents drive for today's bundle yet; the environment records version ${FIRST_VERSION}`
			: `[environment] the agents drive lookup in ${region} failed; the environment records version ${FIRST_VERSION}`,
	);
	return FIRST_VERSION;
}
