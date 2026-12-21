import type { Dev } from "@superset/chats-core";

export const INSTALLED = [
	{ name: "github", displayName: "GitHub", accounts: ["priya-nair"] },
	{ name: "linear", displayName: "Linear", accounts: ["priya@paradev.com"] },
	{ name: "notion", displayName: "Notion", accounts: ["priya@paradev.com"] },
	{ name: "slack", displayName: "Slack", accounts: ["Paradev"] },
];

export const ALL_NAMES = INSTALLED.map((plugin) => plugin.name);

export const OWN_DEV: Dev = {
	id: "dev-relay",
	kind: "personal",
	name: "Relay",
	color: "#4F7CFF",
	ownerId: "person-priya",
	description: "Your personal Dev",
	paradevAccess: true,
	plugins: ["github", "linear"],
};
