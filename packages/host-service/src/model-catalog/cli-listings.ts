import { stripVTControlCharacters } from "node:util";
import type {
	CatalogEffort,
	CatalogModel,
	CliModelListingPresetId,
	ModelTrait,
} from "@superset/shared/agent-models";
import {
	getAgentEffortSupport,
	getAgentModelSupport,
	MODEL_TRAITS,
	uniqueModels,
} from "@superset/shared/agent-models";

const LEVELS = ["none", "minimal", "low", "medium", "high", "xhigh", "max"];
const LEVEL_ALIASES: Record<string, string> = { "extra-high": "xhigh" };
const LEVEL_TOKENS = [...LEVELS, ...Object.keys(LEVEL_ALIASES)].join("|");
const LEVEL_WORD = new RegExp(
	`\\s+(?:${LEVEL_TOKENS.replaceAll("-", " ")})(?=\\s|$)`,
	"gi",
);
const CURSOR_LEVEL_ID = new RegExp(`^(.+?)-(${LEVEL_TOKENS})$`);
const CURSOR_TRAIT_SUFFIX = new RegExp(`-(${MODEL_TRAITS.join("|")})$`);
function traitWord(trait: ModelTrait): RegExp {
	return new RegExp(`\\s+${trait}(?=\\s|$)`, "gi");
}

type Listed = { id: string; label: string; family: string; level?: string };
type Traits = Record<ModelTrait, boolean>;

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

function stripTraits(id: string, traits: Traits): string {
	let rest = id;
	for (
		let match = CURSOR_TRAIT_SUFFIX.exec(rest);
		match;
		match = CURSOR_TRAIT_SUFFIX.exec(rest)
	) {
		traits[match[1] as ModelTrait] = true;
		rest = rest.slice(0, match.index);
	}
	return rest;
}

/** Cursor puts traits before or after the level: `x-thinking-high`, `x-high-thinking-fast`. */
function cursorIdParts(id: string): {
	base: string;
	level?: string;
	traits: Traits;
} {
	const traits: Traits = { fast: false, thinking: false };
	const rest = stripTraits(id, traits);
	const parts = CURSOR_LEVEL_ID.exec(rest);
	const level = levelOf(parts?.[2]);
	if (!level || !parts?.[1]) return { base: rest, traits };
	return { base: stripTraits(parts[1], traits), level, traits };
}

type Family = { base: string; traits: Traits; model: CatalogModel };

/**
 * Gives siblings that differ only in traits one `variant`. Only families with
 * effort levels take part: `grok-4` and `grok-4-fast` can be different models.
 */
function withVariants(families: Family[]): CatalogModel[] {
	const leveled = families.filter((family) => family.model.efforts?.length);
	return families.map((family) => {
		const { base, traits, model } = family;
		const siblings = leveled.filter((entry) => entry.base === base);
		if (siblings.length < 2 || !siblings.includes(family)) return model;
		const varying = MODEL_TRAITS.filter(
			(trait) => new Set(siblings.map((entry) => entry.traits[trait])).size > 1,
		);
		const plain =
			siblings.find((entry) =>
				varying.every((trait) => !entry.traits[trait]),
			) ?? family;
		return {
			...model,
			variant: {
				base,
				label: varying
					.reduce(
						(label, trait) => label.replace(traitWord(trait), ""),
						plain.model.label,
					)
					.trim(),
				...traits,
			},
		};
	});
}

/** cursor-agent lists one model id per effort level, and launches that id. */
export function parseCursorModels(output: string): CatalogModel[] {
	const bundled = getAgentModelSupport("cursor-agent")?.models ?? [];
	const parsed = new Map<string, { base: string; traits: Traits }>();
	const entries = lines(output).flatMap((line): Listed[] => {
		const match = /^([\w./:@+-]+)\s+-\s+(.+)$/.exec(line);
		const id = match?.[1];
		if (!id) return [];
		const label = (match[2] ?? id)
			.replace(/\s+\((?:current|default)(?:, (?:current|default))*\)$/, "")
			.replace(/\s+/g, " ");
		const { base, level, traits } = cursorIdParts(id);
		const family = [
			base,
			...MODEL_TRAITS.filter((trait) => traits[trait]),
		].join("-");
		parsed.set(family, { base, traits });
		return [
			{
				id,
				label,
				family,
				level: level ?? bundledLevel(id),
			},
		];
	});
	const models = families(entries).map((members): Family => {
		const first = members[0] as Listed;
		const launched =
			members.find((entry) => !entry.level) ??
			members.find((entry) => bundled.some((model) => model.id === entry.id)) ??
			members.find((entry) => !entry.label.match(LEVEL_WORD)) ??
			first;
		const { base, traits } = parsed.get(first.family) ?? {
			base: first.family,
			traits: { fast: false, thinking: false },
		};
		return {
			base,
			traits,
			model: {
				id: launched.id,
				label: launched.level
					? launched.label.replace(LEVEL_WORD, "").trim()
					: launched.label,
				...effortsOf("cursor-agent", members, true),
			},
		};
	});
	return uniqueModels(withVariants(models));
}

/** agy lists one id per effort level; a launch takes the family id plus `--effort`. */
export function parseAgyModels(output: string): CatalogModel[] {
	return effortModelFamilies(
		"agy",
		lines(output).flatMap((line) => {
			const [modelId, name] = line.split("\t").map((part) => part.trim());
			return modelId && name ? [{ modelId, name }] : [];
		}),
	);
}

export function effortModelFamilies(
	presetId: string,
	models: { modelId: string; name: string }[],
): CatalogModel[] {
	const bundled = getAgentModelSupport(presetId)?.models ?? [];
	const entries = models.map(({ modelId: id, name: label }): Listed => {
		const parts = /^(.+)-([a-z]+)$/.exec(id);
		const level = levelOf(parts?.[2]);
		return {
			id,
			family: level ? (parts?.[1] ?? id) : id,
			label: level ? label.replace(/\s+\([^)]*\)$/, "") : label,
			level,
		};
	});
	return uniqueModels(
		families(entries).map((members) => {
			const first = members[0] as Listed;
			return {
				id: first.family,
				label:
					bundled.find((entry) => entry.id === first.family)?.label ??
					first.label,
				...effortsOf(presetId, members, false),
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
