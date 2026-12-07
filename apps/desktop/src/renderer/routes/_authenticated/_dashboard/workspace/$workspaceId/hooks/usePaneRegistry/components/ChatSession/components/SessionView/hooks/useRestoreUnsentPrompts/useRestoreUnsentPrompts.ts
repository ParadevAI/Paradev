import type { OutboxEntry } from "@superset/chat/core";
import { keepsUnsentPrompt } from "@superset/chat/react";
import type { ComposerDraft } from "@superset/chat-ui/PromptInput";
import { useEffect, useRef } from "react";
import {
	isEmptyDraft,
	prependToDraft,
} from "../../../Composer/hooks/useComposerDraft";

export function useRestoreUnsentPrompts(
	draftKey: string,
	sessionId: string,
	outbox: OutboxEntry[],
	draftOf: (entry: OutboxEntry) => ComposerDraft,
) {
	const outboxRef = useRef(outbox);
	outboxRef.current = outbox;
	const draftOfRef = useRef(draftOf);
	draftOfRef.current = draftOf;
	useEffect(
		() => () => {
			const unsent = outboxRef.current
				.filter(
					(entry) =>
						(entry.state === "failed" ||
							(entry.state === "queued" && entry.attempts === 0)) &&
						!keepsUnsentPrompt(sessionId, entry.clientId),
				)
				.map((entry) => draftOfRef.current(entry))
				.filter((draft) => !isEmptyDraft(draft));
			if (unsent.length > 0) prependToDraft(draftKey, unsent);
		},
		[draftKey, sessionId],
	);
}
