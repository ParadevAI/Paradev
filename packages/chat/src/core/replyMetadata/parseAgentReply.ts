import { claudeBookkeeping } from "../bookkeeping/claude";
import { codexBookkeeping } from "../bookkeeping/codex";
import { readCodexReply } from "./readCodexReply";
import { withoutTaskNotifications } from "./withoutTaskNotifications";

export type ReplyMetadata = {
	kind:
		| "browser-complete"
		| "archive-thread"
		| "display-automation"
		| "list-automations"
		| "memory-citation"
		| "task-notification";
	raw: string;
};

type ReplyReader = {
	harnesses: readonly string[];
	read: (text: string, streaming: boolean, metadata: ReplyMetadata[]) => string;
};

const readers: readonly ReplyReader[] = [
	{ harnesses: codexBookkeeping.harnesses, read: readCodexReply },
	{
		harnesses: [...claudeBookkeeping.harnesses, "agy-acp"],
		read: (text, streaming, metadata) =>
			withoutTaskNotifications(text, !streaming, (raw) =>
				metadata.push({ kind: "task-notification", raw }),
			),
	},
];

export function parseAgentReply(
	text: string,
	harness: string | undefined,
	streaming = false,
) {
	const metadata: ReplyMetadata[] = [];
	const reader =
		harness && readers.find(({ harnesses }) => harnesses.includes(harness));
	return {
		text: reader ? reader.read(text, streaming, metadata) : text,
		metadata,
	};
}
