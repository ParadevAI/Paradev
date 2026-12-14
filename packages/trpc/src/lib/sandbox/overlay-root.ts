import { sandboxAgentToolsDrive } from "@superset/shared/sandbox/contract";
import { currentBundleSha } from "../../router/environment/current-bundle";
import { findDrive } from "./vercel";

const DRIVE_LOOKUP_TIMEOUT_MS = 30_000;

export type RegionDrives = { found: boolean } | { lookupFailed: string };

/**
 * A region has drives once the release published its agents drive for today's
 * bundle; template and workspace drives are made in the environment's region.
 * A lookup that fails or times out is reported as such, never as no drive.
 */
export async function regionDrives(
	region: string,
	timeoutMs = DRIVE_LOOKUP_TIMEOUT_MS,
): Promise<RegionDrives> {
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
		return { found: Boolean(drive) };
	} catch (error) {
		return {
			lookupFailed: error instanceof Error ? error.message : String(error),
		};
	}
}
