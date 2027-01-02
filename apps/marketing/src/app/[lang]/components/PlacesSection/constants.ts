import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

interface Place {
	id: "computer" | "server" | "cloud" | "phone";
	name: MessageDescriptor;
	description: MessageDescriptor;
	plan: MessageDescriptor;
}

const PAID_PLANS = msg({ message: "Paid plans" });

export const PLACES: Place[] = [
	{
		id: "computer",
		name: msg({ message: "Your computer" }),
		description: msg({
			message:
				"Runs on macOS. The Linux build is experimental, and Windows is planned.",
		}),
		plan: msg({ message: "Free" }),
	},
	{
		id: "server",
		name: msg({ message: "Your own server" }),
		description: msg({
			message:
				"Set up another machine over SSH and run agents on it. Your repositories and agent sign-ins are stored there.",
		}),
		plan: PAID_PLANS,
	},
	{
		id: "cloud",
		name: msg({ message: "Paradev Cloud" }),
		description: msg({
			message:
				"Each workspace runs on its own cloud machine, so agents keep working after you close your laptop. Supports Claude Code, Codex, and Antigravity.",
		}),
		plan: PAID_PLANS,
	},
	{
		id: "phone",
		name: msg({ message: "Your phone" }),
		description: msg({
			message:
				"Start agents, answer their questions, review diffs, and merge pull requests. Runs on iPhone, iPad, and Android.",
		}),
		plan: PAID_PLANS,
	},
];
