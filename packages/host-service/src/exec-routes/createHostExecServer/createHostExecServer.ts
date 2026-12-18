import { homedir } from "node:os";
import { createExecServer, type ExecServer } from "@superset/exec-server";
import { stripTerminalRuntimeEnv } from "../../terminal/env-strip.ts";

export function createHostExecServer(options: {
	root: string;
	env?: NodeJS.ProcessEnv;
}): ExecServer {
	const env: Record<string, string> = {};
	for (const [key, value] of Object.entries(options.env ?? process.env)) {
		if (typeof value === "string") env[key] = value;
	}
	return createExecServer({
		root: options.root,
		cwd: homedir(),
		baseEnv: stripTerminalRuntimeEnv(env),
	});
}
