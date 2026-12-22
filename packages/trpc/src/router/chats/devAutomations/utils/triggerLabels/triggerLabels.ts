import type { TriggerConfigInput } from "@superset/shared/automation-triggers";
import {
	type TriggerOption,
	type TriggerOptionContext,
	type TriggerOptionSource,
	triggerOptionSources,
} from "../../../../integration/trigger-options";

/** Where each kind's id fields get their names: the option group, then the list for each field. */
const NAMED_FIELDS: Partial<
	Record<
		TriggerConfigInput["kind"],
		{ group: string; fields: Record<string, string> }
	>
> = {
	github: {
		group: "github",
		fields: {
			repositories: "repositories",
			actor: "people",
			subjectAuthor: "people",
			assignee: "people",
		},
	},
	slack: {
		group: "slack",
		fields: { channels: "channels", actor: "people" },
	},
	linear: {
		group: "linear",
		fields: {
			teams: "teams",
			projects: "projects",
			labels: "labels",
			toStatus: "statuses",
			assignee: "people",
		},
	},
	sentry: { group: "sentry", fields: { projects: "projects" } },
	notion: {
		group: "notion",
		fields: {
			dataSources: "dataSources",
			actor: "people",
			mentionedUser: "people",
		},
	},
	microsoft_teams: {
		group: "microsoftTeams",
		fields: { teams: "teams", channels: "channels", actor: "people" },
	},
	gmail: { group: "google", fields: { labels: "labels" } },
};

type Sources = Record<string, Record<string, TriggerOptionSource>>;

interface NamedIds {
	field: string;
	ids: string[];
	options: TriggerOption[];
}

async function namedIds(
	configs: TriggerConfigInput[],
	context: TriggerOptionContext,
	sources: Sources,
): Promise<NamedIds[]> {
	const lists = new Map<string, Promise<TriggerOption[]>>();
	const load = (group: string, key: string) => {
		const name = `${group}.${key}`;
		const loading =
			lists.get(name) ??
			Promise.resolve(sources[group]?.[key]?.(context) ?? []).catch(
				(error: unknown) => {
					console.error(`[chats] trigger options ${name} failed:`, error);
					return [];
				},
			);
		lists.set(name, loading);
		return loading;
	};
	return Promise.all(
		configs.flatMap((config) => {
			const named = NAMED_FIELDS[config.kind];
			if (!named) return [];
			return Object.entries(named.fields).flatMap(([field, key]) => {
				const scope = (config as Record<string, unknown>)[field] as
					| { mode: string; ids?: string[] }
					| undefined;
				const ids = scope?.mode === "list" ? (scope.ids ?? []) : [];
				return ids.length
					? [
							load(named.group, key).then((options) => ({
								field,
								ids,
								options,
							})),
						]
					: [];
			});
		}),
	);
}

/** The names of the ids in the triggers, for the ones the provider's lists have. */
export async function triggerLabels(
	configs: TriggerConfigInput[],
	context: TriggerOptionContext,
	sources: Sources = triggerOptionSources,
): Promise<{ labels: Record<string, string>; unknown: string[] }> {
	const found = await namedIds(configs, context, sources);
	return {
		labels: Object.fromEntries(
			found.flatMap(({ ids, options }) =>
				options
					.filter((option) => ids.includes(option.id))
					.map((option) => [option.id, option.label]),
			),
		),
		unknown: unknownIds(found),
	};
}

/** The ids that are not in a list that loaded: an empty list says nothing about them. */
export const unknownIds = (found: NamedIds[]): string[] =>
	found.flatMap(({ field, ids, options }) =>
		options.length
			? ids
					.filter((id) => !options.some((option) => option.id === id))
					.map((id) => `${field}: ${id}`)
			: [],
	);
