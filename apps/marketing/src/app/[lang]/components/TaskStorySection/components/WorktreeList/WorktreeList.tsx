const HOME = "/Users/you";
const TASK_ROOT = `${HOME}/.paradev/worktrees/app`;

const WORKTREES = [
	{ path: `${HOME}/code/app`, commit: "4e1f0c2", branch: "main" },
	{
		path: `${TASK_ROOT}/settings-modal`,
		commit: "9b7d1e4",
		branch: "settings-modal",
		isCurrent: true,
	},
	{
		path: `${TASK_ROOT}/command-palette-v2`,
		commit: "61c0aa8",
		branch: "command-palette-v2",
	},
	{
		path: `${TASK_ROOT}/flaky-auth-tests`,
		commit: "c83e5f7",
		branch: "flaky-auth-tests",
	},
	{
		path: `${TASK_ROOT}/terminal-go-brrr`,
		commit: "0d2b96a",
		branch: "terminal-go-brrr",
	},
];

export function WorktreeList() {
	return (
		<div className="overflow-hidden rounded-xl border border-border bg-[#0b0b0b] p-7 font-mono text-muted-foreground text-xs lg:max-xl:text-[11px] xl:text-[13px]">
			<p className="text-foreground">
				<span className="text-muted-foreground">$ </span>git worktree list
			</p>
			<ul className="mt-5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-3 md:max-lg:grid-cols-[auto_auto_1fr] xl:grid-cols-[auto_auto_1fr]">
				{WORKTREES.map(({ path, commit, branch, isCurrent }) => (
					<li
						key={path}
						className={`contents ${isCurrent ? "text-foreground" : ""}`}
					>
						<span className="truncate">{path}</span>
						<span>{commit}</span>
						<span className="max-md:hidden lg:max-xl:hidden">[{branch}]</span>
					</li>
				))}
			</ul>
		</div>
	);
}
