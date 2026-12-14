import { execFile } from "node:child_process";
import { resolve } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

async function git(args: string[], cwd: string): Promise<string | null> {
	try {
		const { stdout } = await run("git", args, { cwd });
		return stdout.trim();
	} catch {
		return null;
	}
}

/**
 * In a shallow clone every file looks changed in the oldest fetched commit,
 * so the dates would be wrong. Return no date there instead.
 */
export function gitLastModified(cwd: string = process.cwd()) {
	const complete = git(["rev-parse", "--is-shallow-repository"], cwd).then(
		(shallow) => shallow === "false",
	);

	return async (filePath: string): Promise<Date | undefined> => {
		if (!(await complete)) return undefined;
		const iso = await git(
			["log", "-1", "--format=%cI", "--", resolve(cwd, filePath)],
			cwd,
		);
		const date = iso ? new Date(iso) : undefined;
		return date && !Number.isNaN(date.getTime()) ? date : undefined;
	};
}
