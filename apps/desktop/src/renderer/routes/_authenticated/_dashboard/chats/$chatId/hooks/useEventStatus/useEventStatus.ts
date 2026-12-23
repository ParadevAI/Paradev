import { useLingui } from "@lingui/react/macro";
import type { EventStatus } from "@superset/chats-core";
import { useCallback } from "react";

/** What an event waits for, or what a Dev did with it. */
export type EventOutcome = EventStatus | "working" | "waiting" | "needsYou";

/** An event's outcome in words, and the color of its dot. */
export function useEventStatus() {
	const { t } = useLingui();
	return useCallback(
		(status: EventOutcome) =>
			({
				working: {
					label: t({ message: "Working on it" }),
					dot: "bg-muted-foreground/40",
				},
				waiting: {
					label: t({ message: "Starts when one finishes" }),
					dot: "border border-muted-foreground/60",
				},
				needsYou: { label: t({ message: "Needs you" }), dot: "bg-highlight" },
				told: { label: t({ message: "Told the chat" }), dot: "bg-warning" },
				did: { label: t({ message: "Handled" }), dot: "bg-success" },
				skipped: {
					label: t({ message: "Nothing needed" }),
					dot: "bg-muted-foreground/60",
				},
				failed: {
					label: t({ message: "Could not finish" }),
					dot: "bg-destructive",
				},
			})[status],
		[t],
	);
}
