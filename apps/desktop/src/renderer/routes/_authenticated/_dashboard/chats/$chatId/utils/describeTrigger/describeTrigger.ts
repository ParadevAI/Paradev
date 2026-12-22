import { msg } from "@lingui/core/macro";
import type { AutomationTrigger } from "@superset/chats-core";
import { i18n } from "@superset/i18n";
import { formatList } from "@superset/i18n/format";
import type { TriggerConfigInput } from "@superset/shared/automation-triggers";
import { describeSchedule } from "@superset/shared/rrule";
import { TRIGGER_PROVIDERS } from "renderer/routes/_authenticated/_dashboard/automations/components/providers";
import { triggerEventLabel } from "renderer/routes/_authenticated/_dashboard/automations/components/providers/eventLabel";

const NAMES_SHOWN = 2;
/** Their ids are what people call them, so they need no stored name. */
const NAMED_BY_ID = new Set(["branches", "from", "to"]);

export const triggerProvider = (kind: string) =>
	TRIGGER_PROVIDERS.find((provider) => provider.kind === kind);

const listed = (value: unknown): string[] => {
	const scope = value as { mode?: unknown; ids?: unknown } | null | undefined;
	return scope?.mode === "list" && Array.isArray(scope.ids) ? scope.ids : [];
};

function shortList(names: string[]): string {
	const more = names.length - NAMES_SHOWN;
	return formatList(
		more > 0 ? [...names.slice(0, NAMES_SHOWN), `+${more}`] : names,
	);
}

/** What starts an automation, in words: "New message in #support", "Daily at 9:00 AM". */
export function describeTrigger(
	{ kind, config }: AutomationTrigger,
	labels: Record<string, string>,
): string {
	if (kind === "schedule" && typeof config.rrule === "string")
		return describeSchedule(config.rrule);
	const provider = triggerProvider(kind);
	if (!provider) return kind;
	const names = Object.entries(config).flatMap(([field, value]) =>
		listed(value).flatMap(
			(id) => labels[id] ?? (NAMED_BY_ID.has(field) ? id : []),
		),
	);
	const event = triggerEventLabel(provider, {
		...config,
		kind,
	} as TriggerConfigInput);
	if (names.length === 0) return event;
	const places = shortList(names);
	if (kind !== "slack" || config.event !== "message_in_channel")
		return `${event} · ${places}`;
	const filter = config.messageFilter as { pattern?: string } | null;
	const text = filter?.pattern;
	return text
		? i18n._(msg({ message: `New message with “${text}” in ${places}` }))
		: i18n._(msg({ message: `New message in ${places}` }));
}
