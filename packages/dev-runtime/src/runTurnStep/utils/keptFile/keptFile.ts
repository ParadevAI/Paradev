import type { HostClient } from "@superset_sh/harness/embed";

export type KeptFileHost = Pick<
	HostClient,
	"stat" | "readFile" | "writeFile" | "exec" | "output"
>;

export interface KeptFile {
	/** Puts the file back as it was kept; true when it had changed. */
	restore(): Promise<boolean>;
}

const quoted = (text: string) => `'${text.replaceAll("'", `'\\''`)}'`;

const RESTORED = "restored";
const WAIT_MS = 20_000;

/**
 * Keeps a file of the box as it is now, so it can be put back after commands that may change it. A tool hook
 * cannot see what a shell command writes, so the file is compared and replaced in the box itself. The new copy is
 * moved into place, which also replaces a link made in its place.
 */
export async function keepFile(
	host: KeptFileHost,
	opts: { sessionId: string; path: string; id: string },
): Promise<KeptFile> {
	const info = await host.stat({ path: opts.path });
	const kept =
		info.exists && info.isFile
			? (await host.readFile({ path: opts.path })).base64
			: null;
	if (info.exists && !info.isFile) return { restore: async () => false };

	const run = async (command: string) => {
		const job = await host.exec({
			callId: `keep-${opts.id}`,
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
					throw new Error(
						`${opts.path} could not be put back: ${output.trim()}`,
					);
				return output.trim() === RESTORED;
			}
		}
	};

	const path = quoted(opts.path);
	return {
		async restore() {
			if (kept === null)
				return run(
					`if [ -e ${path} ] || [ -L ${path} ]; then rm -rf -- ${path} && echo ${RESTORED}; fi`,
				);
			const copy = `${opts.path}.${opts.id}.kept`;
			await host.writeFile({ path: copy, base64: kept });
			const tmp = quoted(copy);
			return run(
				`if [ -L ${path} ] || [ ! -f ${path} ] || [ "$(cat -- ${path})" != "$(cat -- ${tmp})" ]; then rm -rf -- ${path} && mv -f -- ${tmp} ${path} && echo ${RESTORED}; else rm -f -- ${tmp}; fi`,
			);
		},
	};
}
