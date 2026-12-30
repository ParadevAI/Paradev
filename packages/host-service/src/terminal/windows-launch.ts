import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildPowerShellLaunchScript } from "@superset/shared/agent-prompt-launch";

/**
 * Windows PowerShell reads a script with no byte-order mark in the machine's
 * ANSI code page. A prompt's non-ASCII bytes decode to something else, and
 * measured on 5.1 the script then fails outright rather than running with
 * mojibake. The mark is what makes it read UTF-8.
 */
const UTF8_BOM = "﻿";

/**
 * Stage a Windows launch as a PowerShell script and return the line to type in
 * its place. That line is short, ASCII and free of anything cmd acts on, so it
 * types into cmd and into PowerShell alike and survives being chained behind
 * setup commands with `&&`.
 *
 * The script removes itself before it runs anything, so prompt bytes do not
 * outlive the launch. A launch abandoned before its Enter leaves the file
 * behind instead; the `superset-launch-` prefix puts it under the boot sweep
 * that reaps what a crash stranded.
 *
 * Throws when the file cannot be written: there is no fallback worth having,
 * since the command this replaces cannot be typed into cmd at all.
 */
export function stageWindowsLaunch(commandText: string): string {
	const scriptPath = join(
		tmpdir(),
		`superset-launch-agent-${randomBytes(4).toString("hex")}.ps1`,
	);
	writeFileSync(
		scriptPath,
		`${UTF8_BOM}${buildPowerShellLaunchScript(commandText)}`,
		{ encoding: "utf8", mode: 0o600, flag: "wx" },
	);
	// Windows PowerShell, not pwsh. The arguments in the script are escaped for
	// the command line PowerShell builds itself; pwsh can be configured to pass
	// arguments straight through instead ($PSNativeCommandArgumentPassing
	// Standard), and that mode would deliver the escaping as part of the value.
	// tmpdir paths hold no quote, so plain quoting is enough for either shell.
	return `powershell -NoProfile -ExecutionPolicy Bypass -File "${scriptPath}"`;
}
