import type { Chat } from "@superset/chats-core";
import { fromBootstrap } from "@superset/chats-sync";
import {
	apiDev,
	apiTask,
	bootstrap,
	PRIYA,
} from "@superset/chats-sync/test-fixtures";

export const NOW = new Date("2026-10-10T12:00:00.000Z");

export const STATE = fromBootstrap(
	bootstrap({
		devs: [
			apiDev({
				descriptionText: "",
				paradevAccess: true,
				plugins: ["linear", "github", "gmail"],
			}),
			apiDev({
				id: "m-trip",
				kind: "group",
				name: "Trip",
				color: "#2F6F6A",
				ownerUserId: null,
				groupId: "g-trip",
				description: "The Dev of Trip",
				descriptionText: "The Dev of Trip",
			}),
			apiDev({
				id: "m-scout",
				kind: "added",
				name: "Scout",
				color: "#7C5CFF",
				ownerUserId: null,
				groupId: "g-trip",
				description: "Finds places to eat and stay",
			}),
		],
		groupDevs: [
			{ groupId: "g-me", devId: "m-me", addedBy: "u1" },
			{ groupId: "g-trip", devId: "m-trip", addedBy: "u1" },
			{ groupId: "g-trip", devId: "m-scout", addedBy: "u1" },
			{ groupId: "g-trip", devId: "m-me", addedBy: "u1" },
		],
		messages: [],
		tasks: [
			apiTask({
				id: "t-flights",
				groupId: "g-trip",
				title: "Book the flights to Lisbon",
				assigneeId: null,
				assigneeDevId: "m-trip",
				due: "2026-10-16",
			}),
			apiTask({
				id: "t-hotel",
				groupId: "g-trip",
				title: "Ask the hotel about a late check-in",
				assigneeId: null,
				assigneeDevId: "m-trip",
				status: "in_progress",
				due: "2026-10-09",
			}),
			apiTask({
				id: "t-dinner",
				groupId: "g-trip",
				title: "Find a dinner place for Saturday",
				assigneeId: null,
				assigneeDevId: "m-scout",
				due: "2026-10-17",
			}),
			apiTask({
				id: "t-packing",
				groupId: "g-trip",
				title: "Share the packing list",
				assigneeId: PRIYA.id,
				status: "done",
				due: null,
			}),
		],
	}),
);

const chat = (id: string): Chat => {
	const found = STATE.chats.find((candidate) => candidate.id === id);
	if (!found) throw new Error(`The fixture has no chat ${id}`);
	return found;
};

export const GROUP = chat("g-trip");
export const DIRECT = chat("g-me");

export const MEMORY = {
	available: true,
	instructions:
		"Plan the trip with the group. Keep costs in one list and ask before booking anything over €200.",
	rules: "Flights from Berlin only. Priya does not eat meat.",
};

export const INSTALLED_PLUGINS = [
	["github", "GitHub", "harshith"],
	["linear", "Linear", "harshith@paradev.com"],
	["gmail", "Gmail", "harshith@paradev.com"],
	["notion", "Notion", "harshith@paradev.com"],
].map(([name, displayName, account]) => ({
	name,
	displayName,
	accounts: [account],
	installed: true,
	enabled: true,
}));

export const MEMBERS = [
	{ user: { id: "u1", name: "harshith", image: null } },
	{ user: { id: "u2", name: "Priya", image: null } },
	{ user: { id: "u3", name: "Mateo Alvarez", image: null } },
];
