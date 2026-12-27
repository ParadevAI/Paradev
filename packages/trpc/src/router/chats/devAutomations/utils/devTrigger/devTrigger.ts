import {
	describeTriggerProblems,
	draftTriggerSchema,
	gmailTriggerConfigSchema,
	linearTriggerConfigSchema,
	microsoftTeamsTriggerConfigSchema,
	scheduleTriggerConfigSchema,
	sentryTriggerConfigSchema,
	slackTriggerConfigSchema,
	type TriggerConfigInput,
} from "@superset/shared/automation-triggers";
import type { z } from "zod";
import { BoxRequestError } from "../../../turns/box-auth";

export const SCOPES = new Set([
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

export const FLAGS = new Set(["includeThreadReplies", "hasAttachment"]);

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

/**
 * A trigger's config as a Dev writes it: a list of ids or "any" where the full form has a scope object, and plain text
 * where it has a filter.
 */
export function parseDevTrigger(
	given: Record<string, unknown>,
	now = new Date(),
): TriggerConfigInput {
	const config = Object.fromEntries(
		Object.entries(given).map(([key, value]) => [key, fullValue(key, value)]),
	);
	if (config.kind === "webhook")
		throw invalid(
			"A webhook trigger needs a secret, which only a person can set up",
		);
	if (config.kind === "schedule") config.dtstart ??= now.toISOString();
	if (config.kind === "slack") config.completionReaction ??= null;
	const shape = SHAPES[String(config.kind)]?.safeParse(config);
	const parsed = draftTriggerSchema.safeParse({ config });
	if (!parsed.success) {
		const issue = (shape?.error ?? parsed.error).issues[0];
		const where = issue?.path.join(".");
		throw invalid(
			`${where && shape ? `${where}: ` : ""}${issue?.message ?? "Invalid trigger"}`,
		);
	}
	const { config: valid } = parsed.data;
	if (
		valid.kind === "slack" &&
		valid.event !== "channel_created" &&
		valid.channels.mode !== "list"
	)
		throw invalid("channels: name the channels, any is not one");
	const [problem] = describeTriggerProblems([{ config: valid }]);
	if (problem) throw invalid(`${problem.field}: ${problem.message}`);
	return valid;
}

const isOpen = (value: unknown) =>
	value === null ||
	value === false ||
	(isRecord(value) && value.mode === "any");

function shortValue(value: unknown, labels: Record<string, string>): string {
	if (isRecord(value)) {
		if (Array.isArray(value.ids))
			return value.ids.map((id) => labels[String(id)] ?? String(id)).join(",");
		if (value.mode === "me") return "me";
		if (typeof value.pattern === "string") return value.pattern;
	}
	return String(value);
}

/** A stored config in the form a Dev gives it, with names for ids, so it can send it back. */
export function shortConfig(
	config: object,
	labels: Record<string, string>,
): Record<string, string> {
	return Object.fromEntries(
		Object.entries(config)
			.filter(
				([key, value]) => key !== "kind" && key !== "event" && !isOpen(value),
			)
			.map(([key, value]) => [key, shortValue(value, labels)]),
	);
}
