import type { SelectAutomationEvent } from "@superset/db/schema";

type KeyedEvent = Pick<
	SelectAutomationEvent,
	"provider" | "eventType" | "resourceKey"
>;

const NAMES_ONE_THING: Record<string, (event: KeyedEvent) => boolean> = {
	// A pull request or an issue (`#`), or a branch (`@`); else the whole repository.
	github: ({ resourceKey }) => /^github:[^#@]+[#@]/.test(resourceKey ?? ""),
	slack: ({ eventType }) => eventType !== "channel_created",
	microsoft_teams: ({ eventType }) => eventType !== "channel_created",
	// A page; else a whole data source.
	notion: ({ eventType }) => !eventType.startsWith("data_source."),
};

/**
 * The one thing an event is about, which its trigger's thread is kept for: a pull request, an issue, a Slack thread.
 * Null when its key names only a whole repository or channel: unrelated events must not share a conversation.
 */
export function threadKey(event: KeyedEvent | null): string | null {
	if (!event?.resourceKey) return null;
	const isOneThing = NAMES_ONE_THING[event.provider]?.(event) ?? true;
	return isOneThing ? event.resourceKey : null;
}
