import { randomUUID } from "node:crypto";
import {
	mkdtemp,
	readdir,
	readFile,
	rename,
	rm,
	writeFile,
} from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { z } from "zod";

const PREFIX = ".claude-paradev-";
const TOKEN_FILE = ".paradev-setup-token";
const LABEL_FILE = ".paradev-label";

export const localClaudeTokenInput = z.object({
	token: z
		.string()
		.max(4096)
		.regex(/^sk-ant-oat01-[a-zA-Z0-9_-]{40,}$/),
	label: z.string().trim().min(1).max(100),
	makeDefault: z.boolean(),
	replace: z.string().optional(),
});

export async function createLocalClaudeProfile(
	{ token, label }: z.infer<typeof localClaudeTokenInput>,
	provision: (dir: string) => Promise<void>,
	home = homedir(),
) {
	const dir = await mkdtemp(join(home, PREFIX));
	try {
		await writeFile(
			join(dir, ".claude.json"),
			JSON.stringify({ hasCompletedOnboarding: true }),
			{ mode: 0o600, flag: "wx" },
		);
		await provision(dir);
		await writeFile(join(dir, LABEL_FILE), label, { mode: 0o600, flag: "wx" });
		await writeFile(join(dir, TOKEN_FILE), token, { mode: 0o600, flag: "wx" });
		return dir;
	} catch (error) {
		await rm(dir, { recursive: true, force: true });
		throw error;
	}
}

async function writePrivate(path: string, content: string) {
	const next = `${path}.${randomUUID()}`;
	await writeFile(next, content, { mode: 0o600 });
	await rename(next, path);
}

export async function replaceLocalClaudeToken(
	{
		token,
		label,
	}: Pick<z.infer<typeof localClaudeTokenInput>, "token" | "label">,
	dir: string,
	home = homedir(),
) {
	if (dirname(dir) !== home || (await localClaudeToken(dir)) === null)
		throw new Error(`No local Claude token account at ${dir}.`);
	await writePrivate(join(dir, TOKEN_FILE), token);
	await writePrivate(join(dir, LABEL_FILE), label);
}

export async function findLocalClaudeProfile(token: string, home = homedir()) {
	for (const name of await readdir(home)) {
		if (!name.startsWith(PREFIX)) continue;
		const dir = join(home, name);
		if ((await localClaudeToken(dir)) === token) return dir;
	}
	return null;
}

export async function localClaudeLabel(dir: string) {
	if (!basename(dir).startsWith(PREFIX)) return null;
	return readFile(join(dir, LABEL_FILE), "utf8").catch(() => null);
}

export async function localClaudeToken(dir: string) {
	if (!basename(dir).startsWith(PREFIX)) return null;
	return readFile(join(dir, TOKEN_FILE), "utf8").catch(() => null);
}
