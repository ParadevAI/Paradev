"use client";

import { useLingui } from "@lingui/react/macro";
import { LuGitFork, LuX, LuZap } from "react-icons/lu";
import { AgentLogo } from "@/app/[lang]/components/AgentLogo";
import { SCENES } from "../../constants";
import type { ActiveDemo, PagePhase } from "../../types";
import { IconButton } from "../IconButton";
import { AutomationsScene } from "./components/AutomationsScene";
import { DitherClouds } from "./components/DitherClouds";
import { NewCloudWorkspaceDialog } from "./components/NewCloudWorkspaceDialog";
import { OrchestrateScene } from "./components/OrchestrateScene";
import { PagesScene } from "./components/PagesScene";

interface MainPanelProps {
	activeDemo: ActiveDemo;
	pagePhase: PagePhase;
	playing: boolean;
}

export function MainPanel({ activeDemo, pagePhase, playing }: MainPanelProps) {
	const { t } = useLingui();
	const isAutomate = activeDemo === "Automate Tasks";
	const isCloud = activeDemo === "Cloud Workspaces";
	const isPages = activeDemo === "Publish Pages";
	const isOrchestrate = activeDemo === "Orchestrate Parallel Agents";

	const titles: Record<ActiveDemo, string> = {
		"Orchestrate Parallel Agents": t({
			message: "Plan",
			context: "Name of an agent chat view in the app mockup",
		}),
		"Cloud Workspaces": t({ message: "New workspace" }),
		"Automate Tasks": t({ message: "Automations" }),
		"Publish Pages": t({ message: "Summary" }),
	};

	return (
		<div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl bg-white shadow-xs">
			<div className="flex h-10 shrink-0 items-center justify-between py-1.5 pr-1.5 pl-3">
				<div className="flex items-center gap-2.5">
					{isAutomate ? (
						<LuZap className="size-4 text-foreground" />
					) : (
						<AgentLogo agent="claude" />
					)}
					<span className="font-medium text-foreground">
						{titles[activeDemo]}
					</span>
				</div>
				<div className="flex items-center gap-0.5">
					{SCENES[activeDemo].showChanges && (
						<span className="flex h-7 items-center gap-1.5 rounded-md bg-foreground/[0.06] pr-2 pl-1.5 font-medium tabular-nums">
							<LuGitFork className="size-4 text-foreground/80" />
							<span className="text-emerald-700">+128</span>
							<span className="text-red-700">−41</span>
						</span>
					)}
					<IconButton icon={LuX} />
				</div>
			</div>

			<div className="relative min-h-0 flex-1">
				{isOrchestrate && <OrchestrateScene />}
				{isAutomate && <AutomationsScene />}
				{isCloud && (
					<>
						<DitherClouds
							visible={playing}
							className="pointer-events-none absolute inset-0 h-full w-full bg-linear-to-b from-white via-[#f6f9ff] to-[#d0e1fa]"
						/>
						<div className="pointer-events-none absolute inset-0 flex items-center justify-center pb-24">
							<NewCloudWorkspaceDialog active={playing} />
						</div>
					</>
				)}
				{isPages && <PagesScene phase={pagePhase} />}
			</div>
		</div>
	);
}
