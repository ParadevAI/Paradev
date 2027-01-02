import type { DiffLine, Task } from "../../constants";

const LINE_CLASS: Record<DiffLine[1], string> = {
	"+": "bg-success/10 text-success",
	"-": "bg-destructive/15 text-destructive",
	" ": "",
};

interface TaskDiffProps {
	task: Task;
}

export function TaskDiff({ task }: TaskDiffProps) {
	const added = task.diff.filter(([, sign]) => sign === "+").length;
	const removed = task.diff.filter(([, sign]) => sign === "-").length;

	return (
		<>
			<p className="flex h-11 items-center gap-3 border-border border-b px-4 font-mono text-foreground/90 text-xs">
				<span className="truncate">{task.path}</span>
				<span className="ml-auto flex gap-2">
					<span className="text-success">+{added}</span>
					{removed > 0 && <span className="text-destructive">−{removed}</span>}
				</span>
			</p>
			<code className="block py-2 font-mono text-xs leading-6">
				{task.diff.map(([line, sign, code]) => (
					<span
						key={`${sign}${line}`}
						className={`flex gap-3 px-4 ${LINE_CLASS[sign]}`}
					>
						<span
							aria-hidden="true"
							className="w-5 shrink-0 text-right text-muted-foreground/80 tabular-nums"
						>
							{line}
						</span>
						<span className="w-2 shrink-0">{sign}</span>
						<span className="min-w-0 whitespace-pre-wrap text-foreground/90 [overflow-wrap:anywhere]">
							{code}
						</span>
					</span>
				))}
			</code>
		</>
	);
}
