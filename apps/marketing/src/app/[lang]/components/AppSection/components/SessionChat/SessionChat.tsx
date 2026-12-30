import {
	CircleAlert,
	CornerDownLeft,
	Eye,
	GitCompareArrows,
	Mic,
	Pencil,
	Plus,
	SquareTerminal,
	X,
} from "lucide-react";
import { FaSlack } from "react-icons/fa";
import { AgentLogo } from "../../../AgentLogo";
import { playStep } from "../../../PlayOnView";

export function SessionChat() {
	return (
		<div className="flex min-w-0 flex-1 flex-col">
			<div className="flex h-7 shrink-0 items-center gap-2 pr-3 pl-2 text-xs">
				<span className="flex h-6 items-center gap-1.5 rounded-md bg-[#2a2a2a] px-2">
					<span className="scale-75">
						<AgentLogo agent="claude" />
					</span>
					Settings → modal
					<X strokeWidth={1.5} className="ml-1 size-3 text-[#8d8d8d]" />
				</span>
				<Plus strokeWidth={1.5} className="size-3 text-[#8d8d8d]" />
				<GitCompareArrows strokeWidth={1.5} className="ml-auto size-3" />
				<span className="text-[#4ade80]">+128</span>
				<span className="text-[#f87171]">−41</span>
			</div>
			<div className="flex min-h-0 flex-1 flex-col bg-[#151515] px-4 pt-6 pb-4 lg:rounded-tr-lg">
				<div className="mx-auto flex min-h-0 w-full max-w-[30.5rem] flex-1 flex-col leading-[1.15rem] 2xl:max-w-[40rem] 2xl:text-sm">
					<p
						style={playStep(1)}
						className="play-step mb-4 ml-auto max-w-[19rem] rounded-lg bg-[#242424] px-2.5 py-2"
					>
						Move Settings into a modal so people don't leave their workspace.
						Keep the search filtering, and make ⌘, open it from anywhere.
					</p>
					<div style={playStep(4)} className="play-step">
						<p className="mb-2 flex items-center gap-2 font-medium">
							<AgentLogo agent="claude" />
							Claude Code
							<span className="font-normal text-[#8d8d8d]">2m</span>
						</p>
						<p className="mb-3">
							Plan: extract <code>SettingsPage</code> into{" "}
							<code>SettingsDialog</code>, route ⌘, through the global hotkey
							layer, keep search as-is. Starting now.
						</p>
					</div>
					<div className="flex flex-col gap-2.5 text-[#b4b4b4]">
						<p
							style={playStep(7)}
							className="play-step flex items-center gap-2"
						>
							<Eye strokeWidth={1.5} className="size-3.5" />
							Read 3 files
						</p>
						<p
							style={playStep(9)}
							className="play-step flex items-center gap-2"
						>
							<Pencil strokeWidth={1.5} className="size-3.5" />
							Edited <code className="text-white">SettingsDialog.tsx</code> +86
						</p>
						<p
							style={playStep(11)}
							className="play-step flex items-center gap-2"
						>
							<SquareTerminal strokeWidth={1.5} className="size-3.5" />
							Ran <code className="text-white">bun test settings</code>
						</p>
					</div>
					<div
						style={playStep(13)}
						className="play-step my-3 rounded-lg bg-[#0c0c0c] font-mono text-xs ring-1 ring-white/8 sm:ml-5"
					>
						<p className="flex gap-3 border-b border-white/8 px-3 py-1.5">
							<span className="flex-1 truncate">$ bun test settings</span>
							<span className="text-[#4ade80]">14 passed</span>
							<span className="text-[#f87171]">1 failed</span>
						</p>
						<div className="px-3 py-2 leading-5 text-[#8d8d8d]">
							<p className="flex items-center gap-1.5 text-[#e8e8e8]">
								<CircleAlert className="size-3 shrink-0 text-[#f87171]" />
								<span className="truncate">
									settings-search.test.ts › filters by section
								</span>
							</p>
							<p>
								expected{" "}
								<span className="text-[#e8e8e8]">'?settings=search'</span>
							</p>
							<p>
								received <span className="text-[#f87171]">''</span>
							</p>
						</div>
					</div>
					<p
						style={playStep(15)}
						className="play-step flex items-center gap-2 text-[#b4b4b4]"
					>
						<FaSlack className="size-3.5 shrink-0" />
						<span className="truncate">Post summary to #desktop-team</span>
						<span className="shrink-0 text-[#ffb547]">Slack not connected</span>
					</p>
					<div className="mt-auto">
						<div
							style={playStep(17)}
							className="play-step mx-0.5 flex items-center gap-3 rounded-t-lg border border-b-0 border-[#7a5410] bg-[#2b2010] px-2.5 py-1.5 text-[#ffb547]"
						>
							<span className="flex-1">Connect Slack to continue</span>
							<span className="hidden text-[#b4b4b4] sm:inline">Not now</span>
							<span className="flex items-center gap-1.5 rounded bg-[#ececec] px-2 py-0.5 font-medium text-ink">
								<FaSlack className="size-3" />
								Connect Slack
							</span>
						</div>
						<div className="relative rounded-lg bg-[#242424] px-2.5 pt-2.5 pb-2 text-[#8d8d8d]">
							<p>Reply to Claude Code...</p>
							<p className="mt-3 flex items-center gap-2.5 text-xs text-[#c4c4c4]">
								<Plus strokeWidth={1.5} className="size-3.5" />
								Auto
								<span className="ml-auto">Claude Code · Opus 5.6</span>
								<Mic strokeWidth={1.5} className="size-3.5" />
								<span className="grid size-5 place-items-center rounded bg-[#3a3a3a]">
									<CornerDownLeft strokeWidth={1.5} className="size-3" />
								</span>
							</p>
						</div>
					</div>
				</div>
			</div>
		</div>
	);
}
