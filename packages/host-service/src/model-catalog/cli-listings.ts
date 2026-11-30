import { stripVTControlCharacters } from "node:util";
import type {
	CatalogEffort,
	CatalogModel,
	CliModelListingPresetId,
} from "@superset/shared/agent-models";
import {
	getAgentEffortSupport,
	getAgentModelSupport,
	uniqueModels,
} from "@superset/shared/agent-models";

const LEVELS = ["none", "minimal", "low", "medium", "high", "xhigh", "max"];
const LEVEL_ALIASES: Record<string, string> = { "extra-high": "xhigh" };
const LEVEL_TOKENS = [...LEVELS, ...Object.keys(LEVEL_ALIASES)].join("|");
const LEVEL_WORD = new RegExp(
	`\\s+(?:${LEVEL_TOKENS.replaceAll("-", " ")})(?=\\s|$)`,
	"gi",
);
const CURSOR_LEVEL_ID = new RegExp(
	`^(.+?)-(${LEVEL_TOKENS})((?:-thinking)?(?:-fast)?)$`,
);

type Listed = { id: string; label: string; family: string; level?: string };

function levelOf(token: string | undefined): string | undefined {
	const level = token && (LEVEL_ALIASES[token] ?? token);
	return level && LEVELS.includes(level) ? level : undefined;
}

function lines(output: string): string[] {
	return stripVTControlCharacters(output)
		.replace(/\u200b/g, "")
		.split(/\r?\n/)
		.map((line) => line.trim());
}

function families(entries: Listed[]): Listed[][] {
	const groups = new Map<string, Listed[]>();
	for (const entry of entries) {
		const group = groups.get(entry.family);
		if (group) group.push(entry);
		else groups.set(entry.family, [entry]);
	}
	return [...groups.values()];
}

function effortsOf(
	presetId: string,
	members: Listed[],
	levelIsModel: boolean,
): { efforts?: CatalogEffort[] } {
	const labels = getAgentEffortSupport(presetId)?.efforts ?? [];
	const efforts = LEVELS.flatMap((level) => {
		const member = members.find((entry) => entry.level === level);
		if (!member) return [];
		return [
			{
				id: level,
				label: labels.find((effort) => effort.id === level)?.label ?? level,
				...(levelIsModel ? { model: member.id } : {}),
			},
		];
	});
	return efforts.length ? { efforts } : {};
}

function bundledLevel(id: string): string | undefined {
	const ladders = Object.values(
		getAgentEffortSupport("cursor-agent")?.modelVariants ?? {},
	);
	for (const ladder of ladders) {
		const level = Object.entries(ladder).find(([, model]) => model === id)?.[0];
		if (level) return level;
	}
	return undefined;
}

/** cursor-agent lists one model id per effort level, and launches that id. */
export function parseCursorModels(output: string): CatalogModel[] {
	const bundled = getAgentModelSupport("cursor-agent")?.models ?? [];
	const entries = lines(output).flatMap((line): Listed[] => {
		const match = /^([\w./:@+-]+)\s+-\s+(.+)$/.exec(line);
		const id = match?.[1];
		if (!id) return [];
		const label = (match[2] ?? id)
			.replace(/\s+\((?:current|default)(?:, (?:current|default))*\)$/, "")
			.replace(/\s+/g, " ");
		const parts = CURSOR_LEVEL_ID.exec(id);
		const level = levelOf(parts?.[2]);
		return [
			{
				id,
				label,
				family: level ? `${parts?.[1]}${parts?.[3] ?? ""}` : id,
				level: level ?? bundledLevel(id),
			},
		];
	});
	return uniqueModels(
		families(entries).map((members) => {
			const first = members[0] as Listed;
			const launched =
				members.find((entry) => !entry.level) ??
				members.find((entry) =>
					bundled.some((model) => model.id === entry.id),
				) ??
				members.find((entry) => !entry.label.match(LEVEL_WORD)) ??
				first;
			return {
				id: launched.id,
				label: launched.level
					? launched.label.replace(LEVEL_WORD, "").trim()
					: launched.label,
				...effortsOf("cursor-agent", members, true),
			};
		}),
	);
}

/** agy lists one id per effort level; a launch takes the family id plus `--effort`. */
export function parseAgyModels(output: string): CatalogModel[] {
	const bundled = getAgentModelSupport("agy")?.models ?? [];
	const entries = lines(output).flatMap((line): Listed[] => {
		const [id, label] = line.split("\t").map((part) => part.trim());
		if (!id || !label) return [];
		const parts = /^(.+)-([a-z]+)$/.exec(id);
		const level = levelOf(parts?.[2]);
		return [
			{
				id,
				family: level ? (parts?.[1] ?? id) : id,
				label: level ? label.replace(/\s+\([^)]*\)$/, "") : label,
				level,
			},
		];
	});
	return uniqueModels(
		families(entries).map((members) => {
			const first = members[0] as Listed;
			return {
				id: first.family,
				label:
					bundled.find((entry) => entry.id === first.family)?.label ??
					first.label,
				...effortsOf("agy", members, false),
			};
		}),
	);
}

export const CLI_MODEL_PARSERS: Record<
	CliModelListingPresetId,
	(stdout: string) => CatalogModel[]
> = {
	"cursor-agent": parseCursorModels,
	agy: parseAgyModels,
};
