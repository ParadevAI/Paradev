import type { ChatRow } from "@superset/chats-core";

const NAMES = [
	"Juniper",
	"Eng lead",
	"Release captain",
	"Sol",
	"Docs writer",
	"Bug triage",
	"Design review",
	"On-call",
	"Data analyst",
];

export const DEV_ROWS: ChatRow[] = NAMES.map((name, index) => ({
	chat: {
		id: `chat-${index}`,
		title: name,
		kind: "direct",
		memberIds: ["u1"],
		ownerIds: ["u1"],
		devIds: [`dev-${index}`],
	},
	title: name,
	preview: "",
	at: "2026-12-09T10:00:00.000Z",
	unread: 0,
	asking: null,
	pinned: index === 0,
}));

export const withRow = (index: number, change: Partial<ChatRow>): ChatRow[] =>
	DEV_ROWS.map((row, i) => (i === index ? { ...row, ...change } : row));
