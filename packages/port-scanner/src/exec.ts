import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { resolveCommand } from "@superset/shared/resolve-command";

const execFileAsync = promisify(execFile);

/** Timeout for shell commands to prevent hanging (ms) */
export const EXEC_TIMEOUT_MS = 5000;

export const psCommand = () =>
	resolveCommand("ps", { preferred: ["/bin/ps", "/usr/bin/ps"] });

export const lsofCommand = () =>
	resolveCommand("lsof", { preferred: ["/usr/sbin/lsof", "/usr/bin/lsof"] });

/**
 * Run execFile and tolerate a plain non-zero exit by returning its stdout.
 * lsof exits 1 when no PIDs match the filter, and ps exits 1 when any listed
 * pid is gone — both are legitimate partial results. Aborts, timeouts, and
 * signal-kills are NOT tolerated: partial stdout from a killed child is not a
 * trustworthy snapshot. A full listener scan also rejects partial results,
 * accepting exit 1 only when lsof returned no rows or diagnostics.
 */
export async function runTolerant(
	file: string,
	args: string[],
	{
		allowPartialOutput = true,
		...options
	}: {
		maxBuffer: number;
		timeout: number;
		signal?: AbortSignal;
		allowPartialOutput?: boolean;
		env?: NodeJS.ProcessEnv;
	},
): Promise<string> {
	try {
		const { stdout } = await execFileAsync(file, args, options);
		return stdout;
	} catch (err) {
		if (err && typeof err === "object") {
			const execErr = err as {
				stdout?: string | Buffer;
				stderr?: string | Buffer;
				code?: unknown;
				killed?: boolean;
				signal?: unknown;
				name?: string;
			};
			if (
				execErr.name === "AbortError" ||
				execErr.code === "ABORT_ERR" ||
				execErr.killed ||
				execErr.signal
			) {
				throw err;
			}
			if (typeof execErr.code === "number" && "stdout" in execErr) {
				const stdout = String(execErr.stdout ?? "");
				if (
					allowPartialOutput ||
					(execErr.code === 1 &&
						!stdout.trim() &&
						!String(execErr.stderr ?? "").trim())
				) {
					return stdout;
				}
			}
		}
		throw err;
	}
}
