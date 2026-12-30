import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Cloud, FileText, Layers, type LucideIcon, Zap } from "lucide-react";
import type { ActiveDemo } from "../AppMockup";

export interface DemoOption {
	id: ActiveDemo;
	label: MessageDescriptor;
	title: MessageDescriptor;
	description: MessageDescriptor;
	icon: LucideIcon;
}

export const DEMO_OPTIONS: readonly DemoOption[] = [
	{
		id: "Orchestrate Parallel Agents",
		icon: Layers,
		title: msg({ message: "From issue to pull request" }),
		description: msg({
			message:
				"Run agents in parallel, each on its own branch. Review their work with built-in diffs, PR checks, and agent review, then merge without leaving the app.",
		}),
		label: msg({
			message: "Parallel agents",
		}),
	},
	{
		id: "Cloud Workspaces",
		icon: Cloud,
		title: msg({ message: "Agents that run while you're away" }),
		description: msg({
			message:
				"Start a test run in a cloud workspace. Close your laptop and come back to a diff you can review.",
		}),
		label: msg({
			message: "Cloud Workspaces",
		}),
	},
	{
		id: "Automate Tasks",
		icon: Zap,
		title: msg({
			message: "Run agents on a schedule or when something happens.",
		}),
		description: msg({
			message:
				"Triage issues every morning, draft a weekly changelog, or have an agent review a PR when someone requests your review.",
		}),
		label: msg({
			message: "Automate Tasks",
		}),
	},
	{
		id: "Publish Pages",
		icon: FileText,
		title: msg({ message: "Review agent work with Pages" }),
		description: msg({
			message:
				"Ask your agent to publish its findings. Teammates can comment on the page and the agent can revise it at the same link.",
		}),
		label: msg({
			message: "Publish Pages",
		}),
	},
] as const;
