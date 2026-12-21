import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";

export interface ChatSearchHit {
	chat: string;
	messageId: string;
	author: string;
	at: string;
	snippet: string;
}

export interface ChatLine {
	id: string;
	author: string;
	text: string;
	at: string;
}

/** What the Dev's past chats say, as far as everyone in its turn's chat may read them. The API answers both. */
export interface ChatSearch {
	search(
		query: string,
		options: { limit?: number; before?: string },
	): Promise<{ hits: ChatSearchHit[]; next: string | null }>;
	around(
		messageId: string,
		options: { before?: number; after?: number },
	): Promise<{ chat: string; messages: ChatLine[] }>;
}

export const SEARCH_CHATS_TOOL = "search_chats";
export const READ_AROUND_TOOL = "read_chat_around";
export const CHAT_SEARCH_TOOLS = [SEARCH_CHATS_TOOL, READ_AROUND_TOOL];

const SearchParams = Type.Object({
	query: Type.String({
		description:
			"A few distinctive words: names, terms, an id or a code. Not a sentence",
	}),
	limit: Type.Optional(
		Type.Integer({ minimum: 1, maximum: 10, description: "At most 10" }),
	),
	before: Type.Optional(
		Type.String({
			description: "The cursor an earlier search gave, for the next hits",
		}),
	),
});

const Count = (side: string) =>
	Type.Optional(
		Type.Integer({
			minimum: 0,
			maximum: 20,
			description: `How many messages ${side} it; 5 when not given`,
		}),
	);

const AroundParams = Type.Object({
	messageId: Type.String({
		description: "The message's id, from search_chats or the chat (#1a2b3c4d)",
	}),
	before: Count("before"),
	after: Count("after"),
});

const when = (at: string) => at.slice(0, 16).replace("T", " ");

const text = (body: string) => ({
	content: [{ type: "text" as const, text: body }],
	details: undefined,
});

/**
 * `search_chats` and `read_chat_around`: the Dev reads what was said in its past chats. Results are context for the
 * turn only; nothing is saved.
 */
export function chatSearchExtension(chats: ChatSearch) {
	return (pi: ExtensionAPI) => {
		pi.registerTool({
			name: SEARCH_CHATS_TOOL,
			label: "Search chats",
			description:
				"Search what was said in your past chats that everyone here may read: in your owner's 1:1, every chat you share with them; in a group, this group only. Use it when someone refers to an earlier discussion or decision you don't have. Hits with more of the words come first, then the newest. What you find is context for this turn: to keep something, save it as an owner note, on a task or in a file.",
			promptSnippet: "Search past chats for an earlier discussion or decision",
			parameters: SearchParams,
			async execute(_toolCallId, params) {
				const query = params.query.trim();
				if (!query) throw new Error("Say what to search for");
				const { hits, next } = await chats.search(query, {
					...(params.limit ? { limit: params.limit } : {}),
					...(params.before ? { before: params.before } : {}),
				});
				if (hits.length === 0)
					return text("No messages found. Try other or fewer words.");
				const lines = hits.map(
					(hit) =>
						`- ${when(hit.at)}, ${hit.chat}, ${hit.author} (id ${hit.messageId}): ${hit.snippet}`,
				);
				return text(
					[
						...lines,
						...(next
							? [
									"",
									`More hits: call search_chats again with before "${next}".`,
								]
							: []),
					].join("\n"),
				);
			},
		});
		pi.registerTool({
			name: READ_AROUND_TOOL,
			label: "Read around a message",
			description:
				"Read the messages just before and after one of your past chats' messages, to follow the discussion a search_chats hit is in. The message is marked with >.",
			promptSnippet: "Read the discussion around a past message",
			parameters: AroundParams,
			async execute(_toolCallId, params) {
				const given = params.messageId.trim();
				const { chat, messages } = await chats.around(given, {
					...(params.before !== undefined ? { before: params.before } : {}),
					...(params.after !== undefined ? { after: params.after } : {}),
				});
				const id = given.replace(/^#/, "").toLowerCase();
				return text(
					[
						`In ${chat}:`,
						...messages.map(
							(message) =>
								`${message.id.startsWith(id) ? ">" : " "} ${when(message.at)} ${message.author} #${message.id.slice(0, 8)}: ${message.text}`,
						),
					].join("\n"),
				);
			},
		});
	};
}
