import { Trans } from "@lingui/react/macro";
import { LuSearch } from "react-icons/lu";
import { StateGlyph } from "@/app/[lang]/components/StateGlyph";
import { AGENT_RUNS } from "@/lib/agent-runs";

const PROJECTS = [...new Set(AGENT_RUNS.map(({ project }) => project))];
const OPEN_TASK = AGENT_RUNS[0]?.task;

export function WorkspaceList() {
	return (
		<div className="flex w-56 shrink-0 flex-col border-border border-r bg-background sm:w-64">
			<div className="flex h-11 shrink-0 items-center gap-2 px-4">
				<span className="size-3 rounded-full bg-[#ff5f57]" />
				<span className="size-3 rounded-full bg-[#febc2e]" />
				<span className="size-3 rounded-full bg-[#28c840]" />
			</div>
			<div className="flex flex-col gap-5 px-2 pt-1">
				<span className="flex h-8 items-center gap-2.5 rounded-md bg-foreground/[0.06] px-2 text-muted-foreground">
					<LuSearch className="size-4" />
					<Trans>Search</Trans>
				</span>
				{PROJECTS.map((project) => (
					<div key={project}>
						<p className="px-2 pb-1.5 text-muted-foreground text-xs">
							{project}
						</p>
						{AGENT_RUNS.filter((run) => run.project === project).map(
							({ task, past }) => (
								<p
									key={task}
									className={`flex h-8 items-center gap-2.5 rounded-md px-2 ${task === OPEN_TASK ? "bg-foreground/10 text-foreground" : "text-foreground/80"}`}
								>
									<StateGlyph state={past.at(-1)?.[0] ?? "working"} />
									<span className="truncate">{task}</span>
								</p>
							),
						)}
					</div>
				))}
			</div>
		</div>
	);
}
