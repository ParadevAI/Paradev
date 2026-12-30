/**
 * Prints the tables for saved runs.
 *
 *   bun scripts/chat-open/report.ts <run directory> [<another run directory>]
 */
import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { type ChatOpen, chatOpenFrom } from "./timing-log";

const MILESTONES: [string, (open: ChatOpen) => number | null][] = [
	["stored page parsed", (open) => open.storedParsed],
	["chat mounted (address known)", (open) => open.addressKnown],
	["first rows drawn", (open) => open.firstRows],
	["chat answers before rows", (open) => open.answersBeforeRows],
	["KB before rows", (open) => Math.round(open.charsBeforeRows / 1024)],
	["box answers", (open) => open.boxAnswers],
	["live seed applied", (open) => open.seedReady],
	["stream open", (open) => open.streamOpen],
	["can take a prompt", (open) => open.canPrompt],
	["wake call", (open) => open.wakeMs],
	["stored reads", (open) => open.storedReads.count],
	["stored KB", (open) => Math.round(open.storedReads.chars / 1024)],
	["stored span", (open) => open.storedReads.spanMs],
	["host reads", (open) => open.hostReads.count],
	["host reads refused", (open) => open.hostReads.refused],
	["host KB", (open) => Math.round(open.hostReads.chars / 1024)],
	["backoff waits", (open) => open.waits.length],
	[
		"backoff total",
		(open) => open.waits.reduce((sum, wait) => sum + wait.ms, 0),
	],
];

function median(values: readonly number[]): number {
	const sorted = [...values].sort((a, b) => a - b);
	const middle = Math.floor(sorted.length / 2);
	return sorted.length % 2
		? (sorted[middle] ?? 0)
		: Math.round(((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2);
}

function cell(
	opens: readonly ChatOpen[],
	read: (open: ChatOpen) => number | null,
) {
	const values = opens.map(read).filter((value) => value !== null);
	if (values.length === 0) return "never";
	const missing = opens.length - values.length;
	return `${median(values)} / ${Math.max(...values)}${missing ? ` (${missing} never)` : ""}`;
}

export function printReport(directory: string) {
	const groups = new Map<string, ChatOpen[]>();
	for (const file of readdirSync(directory).sort()) {
		const group = file.match(/^(.+)-\d+\.log$/)?.[1];
		if (!group) continue;
		const open = chatOpenFrom(readFileSync(join(directory, file), "utf8"));
		if (open) groups.set(group, [...(groups.get(group) ?? []), open]);
	}
	const names = [...groups.keys()];
	console.log(`\n${basename(directory)}: median / worst, in ms unless named\n`);
	console.log(`| | ${names.join(" | ")} |`);
	console.log(`|---|${names.map(() => "---").join("|")}|`);
	const row = (name: string, cells: string[]) =>
		console.log(`| ${name} | ${cells.join(" | ")} |`);
	const each = (read: (opens: ChatOpen[]) => string) =>
		names.map((name) => read(groups.get(name) ?? []));
	row(
		"runs",
		each((opens) => String(opens.length)),
	);
	row(
		"first rows from",
		each((opens) =>
			[...new Set(opens.map((open) => open.firstRowsFrom ?? "never"))].join(),
		),
	);
	for (const [name, read] of MILESTONES)
		row(
			name,
			each((opens) => cell(opens, read)),
		);
}

if (import.meta.main) process.argv.slice(2).forEach(printReport);
