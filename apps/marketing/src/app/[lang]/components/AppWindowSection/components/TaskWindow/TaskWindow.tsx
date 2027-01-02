"use client";

import { Trans } from "@lingui/react/macro";
import { useState } from "react";
import { LuGitBranch, LuMousePointerClick } from "react-icons/lu";
import { TaskButton } from "./components/TaskButton";
import { TaskChat } from "./components/TaskChat";
import { TaskDiff } from "./components/TaskDiff";
import { TASKS } from "./constants";

export function TaskWindow() {
	const [selected, setSelected] = useState(0);
	// Every task shares one grid cell, so the tallest one sets a fixed height.
	const panelClass = (index: number) =>
		`[grid-area:1/1] ${index === selected ? "" : "invisible"}`;

	return (
		<figure>
			<div className="@container overflow-hidden rounded-xl border border-border bg-[#0b0b0b] text-[13px] leading-5">
				<div className="flex h-11 items-center gap-4 border-border border-b px-4">
					<span aria-hidden="true" className="flex gap-2">
						<span className="size-3 rounded-full bg-[#ff5f57]" />
						<span className="size-3 rounded-full bg-[#febc2e]" />
						<span className="size-3 rounded-full bg-[#28c840]" />
					</span>
					<span className="flex items-center gap-2 font-mono text-foreground/90 text-xs @3xl:mx-auto">
						<LuGitBranch aria-hidden="true" className="size-3.5" />
						{TASKS[selected]?.branch}
					</span>
				</div>
				<div className="grid grid-cols-1 gap-px bg-border *:bg-[#0b0b0b] @3xl:grid-cols-[17.5rem_minmax(0,1fr)] @min-[64rem]:grid-cols-[17.5rem_minmax(0,1fr)_26rem]">
					<div className="flex flex-col gap-1 p-2">
						{TASKS.map((task, index) => (
							<TaskButton
								key={task.branch}
								task={task}
								isSelected={index === selected}
								onSelect={() => setSelected(index)}
							/>
						))}
					</div>
					<div aria-live="polite" className="grid grid-cols-1">
						{TASKS.map((task, index) => (
							<div key={task.branch} className={panelClass(index)}>
								<TaskChat task={task} />
							</div>
						))}
					</div>
					<div className="grid grid-cols-1 @3xl:col-span-2 @min-[64rem]:col-span-1">
						{TASKS.map((task, index) => (
							<div key={task.branch} className={panelClass(index)}>
								<TaskDiff task={task} />
							</div>
						))}
					</div>
				</div>
			</div>
			<figcaption className="mt-5 flex items-center justify-center gap-2 text-muted-foreground text-sm">
				<LuMousePointerClick aria-hidden="true" className="size-4 shrink-0" />
				<Trans>Select a task to see its branch and diff.</Trans>
			</figcaption>
		</figure>
	);
}
