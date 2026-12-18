import type { HostClient } from "@superset_sh/harness/embed";

export type KeptFileHost = Pick<HostClient, "exec" | "output">;

export interface KeptFile {
	/** Puts the file back as it was kept; true when it had changed. */
	restore(): Promise<boolean>;
}

interface KeepOptions {
	sessionId: string;
	path: string;
	/** Names this step's commands in the box. */
	id: string;
}

const quoted = (text: string) => `'${text.replaceAll("'", `'\\''`)}'`;

const RESTORED = "restored";
const WAIT_MS = 20_000;

/**
 * The copy lives in the box next to the file, under the session's name, so a step stopped before it put the file
 * back leaves it for the session's next step. A `.gone` marker stands for a file that was not there.
 */
function names(opts: KeepOptions) {
	const base = `${opts.path}.${opts.sessionId.replace(/[^A-Za-z0-9_-]/g, "_")}`;
	return {
		path: quoted(opts.path),
		copy: quoted(`${base}.kept`),
		gone: quoted(`${base}.gone`),
	};
}

async function run(
	host: KeptFileHost,
	opts: KeepOptions,
	step: string,
	command: string,
): Promise<string> {
	const job = await host.exec({
		callId: `${step}-${opts.id}`,
		sessionId: opts.sessionId,
		command,
		maxRuntimeMs: WAIT_MS,
	});
	let output = "";
	let offset = 0;
	for (;;) {
		const read = await host.output({
			sessionId: opts.sessionId,
			jobId: job.jobId,
			fromOffset: offset,
			waitMs: WAIT_MS,
		});
		output += read.chunk;
		offset = read.nextOffset;
		if (read.status !== "running") {
			if (read.exitCode !== 0)
				throw new Error(`${opts.path} could not be ${step}: ${output.trim()}`);
			return output.trim();
		}
	}
}

/** Puts back a copy a stopped step left behind; true when the file had changed. */
export async function restoreKeptFile(
	host: KeptFileHost,
	opts: KeepOptions,
): Promise<boolean> {
	const { path, copy, gone } = names(opts);
	const output = await run(
		host,
		opts,
		"restored",
		`if [ -e ${copy} ]; then if [ -L ${path} ] || [ ! -f ${path} ] || ! cmp -s -- ${path} ${copy} 2>/dev/null; then rm -rf -- ${path} && mv -f -- ${copy} ${path} && echo ${RESTORED}; else rm -f -- ${copy}; fi; elif [ -e ${gone} ]; then if [ -e ${path} ] || [ -L ${path} ]; then rm -rf -- ${path} && echo ${RESTORED}; fi; rm -f -- ${gone}; fi`,
	);
	return output === RESTORED;
}

/**
 * Keeps a file of the box as it is now, so it can be put back after commands that may change it. A tool hook
 * cannot see what a shell command writes, so the file is copied, compared and replaced in the box itself. A copy
 * an earlier stopped step left is kept as it is: it holds the file from before that step's change. The copy is
 * moved into place, which also replaces a link made in its place. A folder is not kept.
 */
export async function keepFile(
	host: KeptFileHost,
	opts: KeepOptions,
): Promise<KeptFile> {
	const { path, copy, gone } = names(opts);
	await run(
		host,
		opts,
		"kept",
		`if [ -e ${copy} ] || [ -e ${gone} ]; then exit 0; fi; if [ -f ${path} ]; then cp -- ${path} ${copy}.tmp && mv -f -- ${copy}.tmp ${copy}; elif [ ! -e ${path} ]; then : > ${gone}; fi`,
	);
	return { restore: () => restoreKeptFile(host, opts) };
}
