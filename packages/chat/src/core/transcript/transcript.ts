import type { Turn } from "../../protocol/envelope";
import type {
	Item,
	ToolCall,
	UserContent,
	UserMessage,
} from "../../protocol/items";

/** A user message is keyed by its client id, so a sent prompt and its echo are one row. */
export function transcriptItemKey(item: Item): string {
	return item.kind === "user_message"
		? ((item as UserMessage).clientId ?? item.id)
		: item.id;
}

export function toolRunKey(
	turnId: string,
	items: readonly ToolCall[],
	index: number,
): string {
	return `tools:${turnId}:${items[0]?.id ?? index}`;
}

export function transcriptTurnStatus(
	turn: Turn,
	latest: boolean,
): "failed" | "interrupted" | null {
	if (!latest && turn.error?.kind === "auth") return null;
	return turn.status === "failed" || turn.status === "interrupted"
		? turn.status
		: null;
}

export function stoppedByUser(turn: Turn): boolean {
	return turn.status === "interrupted" && !turn.error?.kind;
}

export function runningTurnId(turns: ReadonlyMap<string, Turn>): string | null {
	for (const turn of turns.values()) {
		if (turn.status === "running") return turn.id;
	}
	return null;
}

export function userMessageText(
	message: { content: readonly UserContent[] },
	separator = "\n",
): string {
	return message.content
		.flatMap((part) =>
			part.type === "text" && !part.hidden ? [part.text] : [],
		)
		.join(separator);
}

/** Whether two messages say the same; a replay has other ids, and can split or join the text. */
export function sameMessage(a: UserMessage, b: UserMessage): boolean {
	if (
		a.content.every((part) => part.type === "text") &&
		b.content.every((part) => part.type === "text")
	)
		return userMessageText(a, "") === userMessageText(b, "");
	return JSON.stringify(a.content) === JSON.stringify(b.content);
}
