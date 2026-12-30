import {
	CircleCheck,
	FileText,
	GitPullRequest,
	Layers,
	Plug,
	Plus,
	Search,
	Settings,
	Zap,
} from "lucide-react";
import { AgentLogo } from "../../../AgentLogo";
import { ShimmerText } from "../../../ShimmerText";
import { THREAD_GROUPS } from "./constants";

const RAIL = [Layers, Zap, CircleCheck, GitPullRequest, FileText, Plug];

export function SessionSidebar() {
	return (
		<div className="hidden shrink-0 lg:flex">
			<div className="flex w-7 flex-col items-center gap-3 pt-[4.25rem] pb-3 text-[#9a9a9a]">
				{RAIL.map((Icon, index) => (
					<Icon
						key={Icon.displayName}
						strokeWidth={1.5}
						className={`size-3.5 ${index === 0 ? "text-white" : ""}`}
					/>
				))}
				<Settings strokeWidth={1.5} className="mt-auto size-3.5" />
			</div>
			<div className="w-[10.25rem] 2xl:w-[13.5rem]">
				<div className="flex h-7 items-center gap-1.5 pl-0.5">
					<i className="size-2 rounded-full bg-[#ff5f57]" />
					<i className="size-2 rounded-full bg-[#febc2e]" />
					<i className="size-2 rounded-full bg-[#28c840]" />
				</div>
				<div className="h-full rounded-tl-lg bg-[#1c1c1c] px-1.5 pt-1.5 text-xs">
					<div className="mb-2 flex h-6 items-center gap-2 rounded-md bg-[#2a2a2a] px-2 text-[#8d8d8d]">
						<Search strokeWidth={1.5} className="size-3" />
						<span className="flex-1">Search...</span>
						<Plus strokeWidth={1.5} className="size-3" />
					</div>
					{THREAD_GROUPS.map((group) => (
						<div key={group.name} className="mb-2.5">
							<p className="px-1.5 pb-0.5 text-[0.6875rem] text-[#8d8d8d]">
								{group.name}
							</p>
							{group.threads.map((thread) => (
								<div
									key={thread.name}
									className={`flex h-[1.25rem] items-center gap-1.5 rounded px-1.5 2xl:h-6 ${thread.active ? "bg-[#333] text-white" : "text-[#c4c4c4]"}`}
								>
									<span className="scale-75 brightness-0 invert">
										<AgentLogo agent={thread.agent} />
									</span>
									<span className="flex-1 truncate">
										{thread.working ? (
											<ShimmerText>{thread.name}</ShimmerText>
										) : (
											thread.name
										)}
									</span>
									{thread.waiting && (
										<i className="size-1 rounded-full bg-[#ffa726]" />
									)}
									{thread.meta && (
										<span className="text-[0.625rem] text-[#8d8d8d]">
											{thread.meta}
										</span>
									)}
								</div>
							))}
						</div>
					))}
				</div>
			</div>
		</div>
	);
}
