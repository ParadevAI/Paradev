import type { Dirent } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { claudeMessageKey } from "./parse";

const LEDGER_DIR = ".superset-moved-usage";

/**
 * A moved Claude session keeps its file on the source host, so both hosts
 * would count the moved history. The destination records the message keys
 * it received but did not already have, and its usage scan skips them.
 */
export async function recordMovedClaudeUsage(
	projectsRoot: string,
	sessionId: string,
	incomingTranscripts: string[],
): Promise<void> {
	const owned = await localSessionKeys(projectsRoot, sessionId);
	const ledgerPath = join(projectsRoot, LEDGER_DIR, `${sessionId}.json`);
	const moved = new Set(await readLedger(ledgerPath));
	for (const text of incomingTranscripts) {
		for (const key of claudeKeysIn(text)) {
			if (!owned.has(key)) moved.add(key);
		}
	}
	if (moved.size === 0) return;
	await mkdir(join(projectsRoot, LEDGER_DIR), { recursive: true });
	await writeFile(ledgerPath, JSON.stringify([...moved]), { mode: 0o600 });
}

export async function readMovedClaudeKeys(
	projectsRoot: string,
): Promise<Set<string>> {
	const keys = new Set<string>();
	let names: string[];
	try {
		names = await readdir(join(projectsRoot, LEDGER_DIR));
	} catch {
		return keys;
	}
	for (const name of names) {
		if (!name.endsWith(".json")) continue;
		for (const key of await readLedger(join(projectsRoot, LEDGER_DIR, name))) {
			keys.add(key);
		}
	}
	return keys;
}

async function readLedger(path: string): Promise<string[]> {
	try {
		const parsed: unknown = JSON.parse(await readFile(path, "utf8"));
		return Array.isArray(parsed)
			? parsed.filter((key): key is string => typeof key === "string")
			: [];
	} catch {
		return [];
	}
}

function claudeKeysIn(text: string): Set<string> {
	const keys = new Set<string>();
	for (const line of text.split("\n")) {
		if (!line.includes('"assistant"')) continue;
		try {
			const key = claudeMessageKey(JSON.parse(line));
			if (key) keys.add(key);
		} catch {}
	}
	return keys;
}

async function localSessionKeys(
	projectsRoot: string,
	sessionId: string,
): Promise<Set<string>> {
	const keys = new Set<string>();
	let projects: Dirent[];
	try {
		projects = await readdir(projectsRoot, { withFileTypes: true });
	} catch {
		return keys;
	}
	for (const project of projects) {
		if (!project.isDirectory() || project.name === LEDGER_DIR) continue;
		const dir = join(projectsRoot, project.name);
		const files = [
			join(dir, `${sessionId}.jsonl`),
			...(await jsonlFilesUnder(join(dir, sessionId))),
		];
		for (const file of files) {
			try {
				for (const key of claudeKeysIn(await readFile(file, "utf8"))) {
					keys.add(key);
				}
			} catch {}
		}
	}
	return keys;
}

async function jsonlFilesUnder(dir: string): Promise<string[]> {
	let entries: Dirent[];
	try {
		entries = await readdir(dir, { withFileTypes: true });
	} catch {
		return [];
	}
	const files: string[] = [];
	for (const entry of entries) {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) files.push(...(await jsonlFilesUnder(path)));
		else if (entry.isFile() && entry.name.endsWith(".jsonl")) files.push(path);
	}
	return files;
}
