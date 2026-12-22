import {
	type DraftTrigger,
	describeTriggerProblems,
	draftTriggerSchema,
	gmailTriggerConfigSchema,
	linearTriggerConfigSchema,
	microsoftTeamsTriggerConfigSchema,
	scheduleTriggerConfigSchema,
	sentryTriggerConfigSchema,
	slackTriggerConfigSchema,
} from "@superset/shared/automation-triggers";
import type { z } from "zod";
import { BoxRequestError } from "../../../turns/box-auth";

const SCOPES = new Set([
	"repositories",
	"branches",
	"labels",
	"actor",
	"subjectAuthor",
	"assignee",
	"channels",
	"emoji",
	"teams",
	"projects",
	"toStatus",
	"level",
	"dataSources",
	"pages",
	"mentionedUser",
	"from",
	"to",
]);
const TEXT_FILTERS = new Set([
	"messageFilter",
	"commentFilter",
	"subjectFilter",
]);

/** The kinds with one shape: checked on their own, a mistake is named instead of "Invalid input". */
const SHAPES: Record<string, z.ZodType> = {
	schedule: scheduleTriggerConfigSchema,
	slack: slackTriggerConfigSchema,
	linear: linearTriggerConfigSchema,
	sentry: sentryTriggerConfigSchema,
	microsoft_teams: microsoftTeamsTriggerConfigSchema,
	gmail: gmailTriggerConfigSchema,
};

const invalid = (message: string) =>
	new BoxRequestError(400, "invalid", message);

function fullValue(key: string, value: unknown): unknown {
	if (SCOPES.has(key)) {
		if (Array.isArray(value)) return { mode: "list", ids: value };
		if (value === "any" || value === "me") return { mode: value };
	}
	if (TEXT_FILTERS.has(key) && typeof value === "string")
		return { pattern: value };
	return value;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

function parseOne(given: unknown, index: number, now: Date): DraftTrigger {
	const at = `Trigger ${index + 1}`;
	if (!isRecord(given))
		throw invalid(`${at}: give a JSON object with its "kind"`);
	const { id, config: nested, connectionId: _connectionId, ...flat } = given;
	const config = Object.fromEntries(
		Object.entries({ ...flat, ...(isRecord(nested) ? nested : {}) }).map(
			([key, value]) => [key, fullValue(key, value)],
		),
	);
	const empty = Object.entries(given).find(
		([key, value]) =>
			SCOPES.has(key) && Array.isArray(value) && value.length === 0,
	);
	if (empty) throw invalid(`${at}: ${empty[0]}: give at least one`);
	if (config.kind === "webhook")
		throw invalid(
			"A webhook trigger needs a secret, which only a person can set up",
		);
	if (config.kind === "schedule") config.dtstart ??= now.toISOString();
	if (config.kind === "slack") config.completionReaction ??= null;
	const shape = SHAPES[String(config.kind)]?.safeParse(config);
	const parsed = draftTriggerSchema.safeParse({
		...(id === undefined ? {} : { id }),
		config,
	});
	if (parsed.success) {
		const { config: valid } = parsed.data;
		if (
			valid.kind === "slack" &&
			valid.event !== "channel_created" &&
			valid.channels.mode !== "list"
		)
			throw invalid(`${at}: channels: say which channels, by id`);
		return parsed.data;
	}
	const issue = (shape?.error ?? parsed.error).issues[0];
	const where = issue?.path.join(".");
	throw invalid(
		`${at}: ${where && shape ? `${where}: ` : ""}${issue?.message ?? "Invalid trigger"}`,
	);
}

/**
 * Triggers as a Dev writes them: the config on its own, a list of ids or "any"
 * where the full form has a scope object, and plain text where it has a filter.
 */
export function parseDevTriggers(
	given: unknown[],
	now = new Date(),
): DraftTrigger[] {
	const triggers = given.map((trigger, index) => parseOne(trigger, index, now));
	const [problem] = describeTriggerProblems(triggers);
	if (problem) {
		throw invalid(
			`Trigger ${problem.index + 1}: ${problem.field}: ${problem.message}`,
		);
	}
	return triggers;
}

function shortValue(value: unknown): unknown {
	if (!isRecord(value)) return value;
	if (value.mode === "list") return value.ids;
	if (value.mode === "me") return "me";
	if (typeof value.pattern === "string") return value.pattern;
	return value;
}

const isOpen = (value: unknown) =>
	value === null ||
	value === false ||
	(isRecord(value) && value.mode === "any");

/** A stored trigger in the form `parseDevTriggers` takes, so a Dev can send it back. */
export function shortTrigger(trigger: {
	id: string;
	config: object;
}): Record<string, unknown> {
	return {
		id: trigger.id,
		...Object.fromEntries(
			Object.entries(trigger.config)
				.filter(([, value]) => !isOpen(value))
				.map(([key, value]) => [key, shortValue(value)]),
		),
	};
}
