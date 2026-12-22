import { useLingui } from "@lingui/react/macro";
import type { EventStatus } from "@superset/chats-core";
import { useCallback } from "react";

/** What a Dev did with an event, in words, and the color of its dot. */
export function useEventStatus() {
	const { t } = useLingui();
	return useCallback(
		(status: EventStatus | "working") =>
			({
				working: {
					label: t({ message: "Working on it" }),
					dot: "bg-muted-foreground/40",
				},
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
