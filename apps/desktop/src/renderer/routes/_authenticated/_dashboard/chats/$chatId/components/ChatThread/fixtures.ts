import type { ChatState, MessageLoad } from "@superset/chats-core";
import { fromBootstrap } from "@superset/chats-sync";
import { apiMessage, smallBootstrap } from "@superset/chats-sync/test-fixtures";

export const NOW = new Date("2026-10-10T12:00:00.000Z");

export const CHAT_ID = "g-me";

const LAST = apiMessage({
	id: "m3",
	authorId: null,
	authorDevId: "m-me",
	text: "Booked. The confirmation is in your inbox.",
	at: "2026-10-10T09:07:00.000Z",
});

export const LOADED: ChatState = fromBootstrap(
	smallBootstrap({
		messages: [
			apiMessage({
				id: "m1",
				text: "Can you book a table for four on Friday?",
				at: "2026-10-10T09:00:00.000Z",
			}),
			apiMessage({
				id: "m2",
				authorId: null,
				authorDevId: "m-me",
				text: "Osteria Lucca has 19:30 free. Shall I take it?",
				at: "2026-10-10T09:02:00.000Z",
			}),
			LAST,
		],
		groupsWithOlderMessages: [],
	}),
);

const UNLOADED = fromBootstrap(smallBootstrap({ messages: [LAST] }));

export const withLoad = (
	have: MessageLoad["have"],
	status: MessageLoad["status"],
): ChatState => ({
	...(have === "last" ? UNLOADED : LOADED),
	messageLoads: { [CHAT_ID]: { have, status } },
});
