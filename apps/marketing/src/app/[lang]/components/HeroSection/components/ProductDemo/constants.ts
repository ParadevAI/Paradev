import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Cloud, FileText, Layers, type LucideIcon, Zap } from "lucide-react";
import type { ActiveDemo } from "../AppMockup";

export interface DemoOption {
	id: ActiveDemo;
	label: MessageDescriptor;
	icon: LucideIcon;
}

export const DEMO_OPTIONS: readonly DemoOption[] = [
	{
		id: "Orchestrate Parallel Agents",
		icon: Layers,
		label: msg({
			message: "Parallel agents",
		}),
	},
	{
		id: "Cloud Workspaces",
		icon: Cloud,
		label: msg({
			message: "Cloud Workspaces",
		}),
	},
	{
		id: "Automate Tasks",
		icon: Zap,
		label: msg({
			message: "Automate Tasks",
		}),
	},
	{
		id: "Publish Pages",
		icon: FileText,
		label: msg({
			message: "Publish Pages",
		}),
	},
] as const;
