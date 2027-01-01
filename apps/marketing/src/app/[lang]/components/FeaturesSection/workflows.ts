import { msg } from "@lingui/core/macro";

export const WORKFLOWS = [
	{
		id: "cloud",
		title: msg({ message: "Cloud workspaces" }),
		description: msg({
			message:
				"Each workspace gets its own cloud machine and keeps working when your laptop is closed. Check in from your desktop or phone.",
		}),
		screenshot: "cloud-workspaces",
	},
	{
		id: "automations",
		title: msg({ message: "Automations" }),
		description: msg({
			message:
				"Start an agent from a schedule, an event in your tools, or a webhook. Each run opens a workspace you can review.",
		}),
		screenshot: "automations",
	},
	{
		id: "mobile",
		title: msg({ message: "Mobile" }),
		description: msg({
			message:
				"Check on agents and review their work from iPhone, iPad, or Android.",
		}),
		screenshot: "mobile-desktop",
	},
];
