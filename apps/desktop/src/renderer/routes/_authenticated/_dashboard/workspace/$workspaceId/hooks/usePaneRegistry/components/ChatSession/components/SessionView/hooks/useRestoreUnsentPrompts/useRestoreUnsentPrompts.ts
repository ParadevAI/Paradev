import type { OutboxEntry } from "@superset/chat/core";
import type { ComposerDraft } from "@superset/chat-ui/PromptInput";
import { useEffect, useRef } from "react";
import {
	isEmptyDraft,
	prependToDraft,
} from "../../../Composer/hooks/useComposerDraft";

/** A held chat cannot send what it holds, so on unmount its unsent prompts move to the composer. Otherwise the session's outbox keeps them. */
export function useRestoreUnsentPrompts(
	draftKey: string,
	held: boolean,
	outbox: OutboxEntry[],
	draftOf: (entry: OutboxEntry) => ComposerDraft,
	discard: (clientId: string) => void,
) {
	const latest = useRef({ held, outbox, draftOf, discard });
	latest.current = { held, outbox, draftOf, discard };
	useEffect(
		() => () => {
			const { held, outbox, draftOf, discard } = latest.current;
			if (!held) return;
			const unsent = outbox.filter(
				(entry) =>
					entry.state === "failed" ||
					(entry.state === "queued" && entry.attempts === 0),
			);
			for (const entry of unsent) discard(entry.clientId);
			const drafts = unsent
				.map((entry) => draftOf(entry))
				.filter((draft) => !isEmptyDraft(draft));
			if (drafts.length > 0) prependToDraft(draftKey, drafts);
		},
		[draftKey],
	);
}
