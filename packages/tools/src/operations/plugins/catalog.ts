import type { RouterOutputs } from "@superset/trpc";
import type { ToolContext } from "../../context";

export type CatalogRow = RouterOutputs["plugins"]["list"][number];

export type PluginStatus =
	| "ready"
	| "needs_connection"
	| "disabled"
	| "not_installed";

export function pluginStatus(row: CatalogRow): PluginStatus {
	if (!row.installed) return "not_installed";
	if (!row.enabled) return "disabled";
	if (row.connector && row.connections.length === 0) return "needs_connection";
	return "ready";
}

export const STATUS_ORDER: Record<PluginStatus, number> = {
	ready: 0,
	needs_connection: 1,
	disabled: 2,
	not_installed: 3,
};

const STOP_WORDS = new Set([
	"a",
	"an",
	"and",
	"are",
	"as",
	"at",
	"be",
	"by",
	"can",
	"do",
	"for",
	"from",
	"get",
	"how",
	"in",
	"into",
	"is",
	"it",
	"me",
	"my",
	"of",
	"on",
	"or",
	"our",
	"please",
	"the",
	"this",
	"to",
	"up",
	"use",
	"using",
	"via",
	"we",
	"with",
	"you",
	"your",
]);

function words(text: string): string[] {
	return text
		.normalize("NFKC")
		.toLowerCase()
		.replace(/(\p{L})-(\p{L})/gu, "$1$2")
		.split(/[^\p{L}\p{N}]+/u)
		.filter((word) => word.length > 0 && !STOP_WORDS.has(word));
}

function nameMatches(name: readonly string[], joined: string, word: string) {
	return name.includes(word) || (word.length >= 3 && joined.includes(word));
}

function score(row: CatalogRow, query: readonly string[]): number {
	const nameWords = words(`${row.name} ${row.displayName}`);
	const name = nameWords.join(" ");
	const about = words(
		[
			row.description,
			row.category,
			...row.skills.flatMap((skill) => [skill.name, skill.description]),
		].join(" "),
	);
	let total = 0;
	for (const word of query) {
		if (nameMatches(nameWords, name, word)) total += 5;
		if (word.length < 3) continue;
		total += about.filter((candidate) => candidate.startsWith(word)).length;
	}
	return total;
}

export function rankPlugins(
	rows: readonly CatalogRow[],
	query: string,
	limit: number,
): CatalogRow[] {
	const terms = words(query);
	if (terms.length === 0) return [];
	return rows
		.map((row) => ({ row, score: score(row, terms) }))
		.filter((entry) => entry.score > 0)
		.sort(
			(a, b) =>
				b.score - a.score ||
				STATUS_ORDER[pluginStatus(a.row)] - STATUS_ORDER[pluginStatus(b.row)] ||
				a.row.name.localeCompare(b.row.name),
		)
		.slice(0, limit)
		.map((entry) => entry.row);
}

export function loadCatalog(ctx: ToolContext): Promise<CatalogRow[]> {
	return ctx.api.plugins.list.query({ includeOrganization: true });
}
