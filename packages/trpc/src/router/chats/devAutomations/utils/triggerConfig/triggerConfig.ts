import type { TriggerConfigValue } from "@superset/dev-runtime/triggers";
import type { TriggerOption } from "../../../../integration/trigger-options";
import { BoxRequestError } from "../../../turns/box-auth";
import { FLAGS, SCOPES } from "../devTrigger";
import type { TriggerAppSpec } from "../triggerCatalogue";
import { NAMED_FIELDS } from "../triggerLabels";

const invalid = (message: string) =>
	new BoxRequestError(400, "invalid", message);

/** What an id of each app looks like, for when its lists cannot be read. */
const IDS: Record<string, RegExp> = {
	slack: /^[CGDUW][A-Z0-9]+$/,
	github: /^\d+$/,
	sentry: /^\d+$/,
	linear: /^[0-9a-f-]{36}$/,
	notion: /^[0-9a-f-]{32,36}$/,
	microsoft_teams: /^(?:[0-9a-f-]{36}|19:.+)$/,
	gmail: /^(?:Label_\d+|[A-Z_]+)$/,
};
const CLOSE_MAX = 5;

const plain = (name: string) => name.trim().replace(/^[#@]/, "").toLowerCase();

const fullName = ({ label, hint }: TriggerOption) =>
	hint ? `${hint}/${label}` : label;

/** A label without the team it is in: `Backlog · ENG` is Backlog, `Acme › General` is General. */
const shortName = ({ label }: TriggerOption) =>
	label.split(" · ")[0]?.split(" › ").at(-1) ?? label;

function matching(options: TriggerOption[], given: string): TriggerOption[] {
	const byId = options.filter((option) => option.id === given);
	if (byId.length) return byId;
	const name = plain(given);
	const named = options.filter(
		(option) =>
			plain(option.label) === name || plain(fullName(option)) === name,
	);
	return named.length
		? named
		: options.filter((option) => plain(shortName(option)) === name);
}

interface Named {
	ids: string[];
	labels: Record<string, string>;
}

function findNamed(
	spec: { app: string; name: string; key: string },
	values: string[],
	options: TriggerOption[],
): Named {
	if (options.length === 0) {
		const unclear = values.find((value) => !IDS[spec.app]?.test(value));
		if (unclear)
			throw invalid(
				`${spec.name} did not list its ${spec.key}, so "${unclear}" cannot be looked up: give its id`,
			);
		return { ids: values, labels: {} };
	}
	const found = values.map((value) => {
		const matches = matching(options, value);
		const [one, ...others] = matches;
		if (one && others.length === 0) return one;
		if (one)
			throw invalid(
				`${spec.key}: "${value}" is more than one: ${matches
					.slice(0, CLOSE_MAX)
					.map((option) => `${fullName(option)} (${option.id})`)
					.join(", ")}. Give the id`,
			);
		const name = plain(value);
		const close = options
			.filter((option) => {
				const other = plain(fullName(option));
				return other.includes(name) || name.includes(plain(option.label));
			})
			.slice(0, CLOSE_MAX);
		throw invalid(
			`${spec.key}: ${spec.name} has no "${value}"${close.length ? `. Close: ${close.map(fullName).join(", ")}` : ""}`,
		);
	});
	return {
		ids: [...new Set(found.map((option) => option.id))],
		labels: Object.fromEntries(found.map(({ id, label }) => [id, label])),
	};
}

const asList = (value: TriggerConfigValue): string[] =>
	(Array.isArray(value) ? value : String(value).split(","))
		.map((part) => part.trim())
		.filter(Boolean);

const asFlag = (key: string, value: TriggerConfigValue): boolean => {
	const said = String(value).toLowerCase();
	if (said !== "true" && said !== "false")
		throw invalid(`${key} is true or false`);
	return said === "true";
};

/** Says what an event takes, the needed fields first in words. */
export function fieldsText(event: { config: string[]; needs?: string[] }) {
	const { config, needs = [] } = event;
	const others = config.filter((key) => !needs.includes(key));
	return [
		...(needs.length ? [`It needs ${needs.join(" and ")}`] : []),
		...(others.length
			? [`${needs.length ? "it can take" : "It can take"} ${others.join(", ")}`]
			: []),
	].join("; ");
}

/**
 * The config of an app's event from the values a Dev gave: names become the ids the app's lists have, and a value
 * that is one name with commas in it stays one. `list` loads one of the app's lists.
 */
export async function triggerConfig(
	{ app, spec, event }: { app: string; spec: TriggerAppSpec; event: string },
	given: Record<string, TriggerConfigValue>,
	list: (key: string) => Promise<TriggerOption[]>,
): Promise<{
	config: Record<string, unknown>;
	labels: Record<string, string>;
}> {
	const fields = spec.events[event];
	if (!fields) throw invalid(`${spec.name} has no event "${event}"`);
	const what = event || `A ${app}`;
	for (const key of Object.keys(given)) {
		if (!fields.config.includes(key))
			throw invalid(`${what} has no config "${key}". ${fieldsText(fields)}`);
	}
	const isEmpty = (value: TriggerConfigValue | undefined) =>
		value === undefined || asList(value).length === 0;
	const missing = (fields.needs ?? []).filter((key) => isEmpty(given[key]));
	if (missing.length)
		throw invalid(
			`${what} is missing ${missing.join(" and ")}: give each as config. ${fieldsText(fields)}`,
		);
	const empty = Object.keys(given).find((key) => isEmpty(given[key]));
	if (empty) throw invalid(`${empty} is empty: give a value or leave it out`);

	const labels: Record<string, string> = {};
	const named = NAMED_FIELDS[app as keyof typeof NAMED_FIELDS]?.fields ?? {};
	const config = await Promise.all(
		Object.entries(given).map(
			async ([key, value]): Promise<[string, unknown]> => {
				if (FLAGS.has(key)) return [key, asFlag(key, value)];
				if (!SCOPES.has(key)) {
					if (Array.isArray(value)) throw invalid(`${key} takes one value`);
					if (key === "completionReaction")
						return [
							key,
							value === "none" ? null : String(value).replaceAll(":", ""),
						];
					return [key, String(value)];
				}
				const values = asList(value);
				const [only] = values;
				if (values.length === 1 && (only === "any" || only === "me"))
					return [key, only];
				const listKey = named[key];
				if (!listKey)
					return [
						key,
						key === "emoji"
							? values.map((name) => name.replaceAll(":", ""))
							: values,
					];
				const options = await list(listKey);
				const whole = typeof value === "string" ? value.trim() : null;
				const found = findNamed(
					{ app, name: spec.name, key },
					whole && matching(options, whole).length ? [whole] : values,
					options,
				);
				Object.assign(labels, found.labels);
				return [key, found.ids];
			},
		),
	);
	return { config: Object.fromEntries(config), labels };
}
