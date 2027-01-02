import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { IconType } from "react-icons";
import { FaGithub } from "react-icons/fa";
import { LuClock } from "react-icons/lu";
import { SiSentry } from "react-icons/si";

const CELLS_PER_DAY = 12;
export const CELLS_PER_WEEK = 7 * CELLS_PER_DAY;

export interface Automation {
	name: string;
	icon: IconType | { image: string };
	trigger: MessageDescriptor;
	runs: readonly (readonly [startCell: number, cells: number])[];
	lastRun: MessageDescriptor;
	isRunning?: boolean;
}

export const AUTOMATIONS: readonly Automation[] = [
	{
		name: "sentry-triage",
		icon: SiSentry,
		trigger: msg({ message: "Issue created" }),
		runs: [
			[3, 3],
			[17, 2],
			[20, 4],
			[39, 3],
			[54, 2],
			[57, 2],
			[61, 5],
			[81, 3],
		],
		lastRun: msg({ message: "running" }),
		isRunning: true,
	},
	{
		name: "pr-review",
		icon: FaGithub,
		trigger: msg({ message: "Review requested" }),
		runs: [
			[4, 2],
			[8, 2],
			[16, 3],
			[21, 2],
			[28, 2],
			[32, 2],
			[40, 2],
			[43, 3],
			[52, 2],
			[56, 2],
			[69, 3],
			[82, 2],
		],
		lastRun: msg({ message: "✓ 12m ago" }),
	},
	{
		name: "bug-reports",
		icon: { image: "/plugins/slack-icon.svg" },
		trigger: msg({ message: "Message in channel" }),
		runs: [
			[6, 2],
			[31, 4],
			[44, 2],
			[66, 3],
			[81, 2],
		],
		lastRun: msg({ message: "✓ 2h ago" }),
	},
	{
		name: "daily-triage",
		icon: LuClock,
		trigger: msg({ message: "daily 9:00" }),
		runs: Array.from({ length: 7 }, (_, day) => [9 + day * CELLS_PER_DAY, 2]),
		lastRun: msg({ message: "✓ 2h ago" }),
	},
	{
		name: "dep-upgrades",
		icon: LuClock,
		trigger: msg({ message: "weekly" }),
		runs: [[67, 5]],
		lastRun: msg({ message: "✓ 1d ago" }),
	},
];
