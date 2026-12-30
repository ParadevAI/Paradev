import { Trans } from "@lingui/react/macro";
import { Check, Search } from "lucide-react";
import type { ReactNode } from "react";
import { type AgentId, AgentLogo } from "../../../AgentLogo";

interface Thread {
	name: string;
	agent: AgentId;
}

const NEEDS_YOU: Thread[] = [
	{ name: "Sign-up form", agent: "claude" },
	{ name: "Switch to UTC?", agent: "codex" },
];
const WORKING: Thread[] = [
	{ name: "Stream large exports", agent: "claude" },
	{ name: "Trace the login loop", agent: "cursor" },
	{ name: "Tidy empty states", agent: "gemini" },
	{ name: "Split billing service", agent: "claude" },
	{ name: "Nightly evals", agent: "opencode" },
];
const DONE: Thread[] = [
	{ name: "Stop stale searches", agent: "codex" },
	{ name: "Check other forms", agent: "claude" },
	{ name: "Update date-fns", agent: "claude" },
];

export function ThreadList() {
	return (
		<div className="hidden w-[14.5rem] shrink-0 border-r border-border bg-muted px-3 py-4 lg:block">
			<div className="flex gap-[7px] px-1.5 pb-[1.125rem]">
				<i className="size-[11px] rounded-full bg-[#ec6a5e]" />
				<i className="size-[11px] rounded-full bg-[#f4bf4f]" />
				<i className="size-[11px] rounded-full bg-[#61c554]" />
			</div>
			<div className="flex h-8 items-center gap-2.5 rounded-lg bg-[#eae8e2] px-2.5 text-muted-foreground">
				<Search strokeWidth={1.5} className="size-3.5" />
				<Trans>Search</Trans>
			</div>
			<ThreadGroup
				label={<Trans>Needs you</Trans>}
				threads={NEEDS_YOU}
				selected="Sign-up form"
				status={<span className="size-[7px] rounded-full bg-ember" />}
			/>
			<ThreadGroup label={<Trans>Working</Trans>} threads={WORKING} />
			<ThreadGroup
				label={<Trans>Done today</Trans>}
				threads={DONE}
				status={<Check strokeWidth={1.5} className="size-3.5 text-leaf" />}
			/>
		</div>
	);
}

function ThreadGroup({
	label,
	threads,
	selected,
	status,
}: {
	label: ReactNode;
	threads: Thread[];
	selected?: string;
	status?: ReactNode;
}) {
	return (
		<div className="pt-4">
			<p className="px-2.5 pb-1 text-[0.8125rem] text-muted-foreground">
				{label}
			</p>
			{threads.map((thread) => (
				<div
					key={thread.name}
					className={`flex h-8 items-center gap-2.5 rounded-[7px] px-2.5 ${thread.name === selected ? "bg-card shadow-[0_1px_2px_#1f1f1c14]" : "text-[#55544e]"}`}
				>
					<AgentLogo agent={thread.agent} />
					<span className="flex-1 truncate">{thread.name}</span>
					{status}
				</div>
			))}
		</div>
	);
}
