export interface StagedCommand {
	/** Where to write the script: the base path plus the shell's extension. */
	scriptPath: string;
	/** What the file holds, including whatever deletes it. */
	body: string;
	/** The short line to type in the command's place. */
	typedLine: string;
}

/**
 * What a staged launch looks like for the shell that will read it.
 *
 * A POSIX shell and fish both source the file and keep reading from the
 * already-open fd, so the script deletes itself on its first line and cleanup
 * never waits on a long-running agent. cmd has no `.`, and it reads each line
 * of a batch file back from disk by offset — deleting the file under it ends
 * the run — so the delete goes last instead, where `(goto)` outside a label is
 * what ends the file quietly and `@` keeps that line off the screen. `(goto)`
 * also clears ERRORLEVEL, so a failed command reports success to whatever
 * follows the typed line: nothing does, and the ` && ` a chained command
 * relies on sits inside the file, where it still short-circuits.
 *
 * tmpdir paths hold no quote, so one level of quoting serves every shell.
 */
export function stagedCommandFor(
	shellName: string,
	scriptPathBase: string,
	commandText: string,
): StagedCommand {
	if (/^cmd(\.exe)?$/i.test(shellName)) {
		const scriptPath = `${scriptPathBase}.cmd`;
		return {
			scriptPath,
			body: `${commandText}\n@(goto) 2>nul & del "%~f0"\n`,
			typedLine: `call "${scriptPath}"`,
		};
	}
	const scriptPath = `${scriptPathBase}.sh`;
	const quotedPath = `'${scriptPath.replaceAll("'", "'\\''")}'`;
	const sourceKeyword = shellName === "fish" ? "source" : ".";
	return {
		scriptPath,
		body: `command rm -f -- ${quotedPath}\n${commandText}\n`,
		typedLine: `${sourceKeyword} ${quotedPath}`,
	};
}
