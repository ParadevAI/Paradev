"use client";

import { useLingui } from "@lingui/react/macro";
import { cn } from "@superset/ui/utils";
import { SlashSquareIcon } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { optionId, useActiveDescendant } from "../../hooks/useActiveDescendant";
import type { PromptInputCommand } from "../../types";

export type CommandMenuProps = {
	commands: PromptInputCommand[];
	selectedIndex: number | null;
	onHighlight: (index: number) => void;
	onSelect: (command: PromptInputCommand) => void;
	activeDescendantOwner?: HTMLElement | null;
};

export function CommandMenu({
	commands,
	selectedIndex,
	onHighlight,
	onSelect,
	activeDescendantOwner,
}: CommandMenuProps) {
	const { t } = useLingui();
	const listboxId = useId();
	const listRef = useRef<HTMLDivElement>(null);
	useActiveDescendant(
		commands.length > 0 ? activeDescendantOwner : null,
		listboxId,
		selectedIndex,
	);
	useEffect(() => {
		if (selectedIndex == null) return;
		listRef.current
			?.querySelector(`[data-index="${selectedIndex}"]`)
			?.scrollIntoView({ block: "nearest" });
	}, [selectedIndex]);

	if (commands.length === 0) return null;
	const runs: {
		group: string | null;
		start: number;
		commands: PromptInputCommand[];
	}[] = [];
	commands.forEach((command, index) => {
		const group = command.group ?? null;
		const last = runs.at(-1);
		if (last && last.group === group) last.commands.push(command);
		else runs.push({ group, start: index, commands: [command] });
	});
	return (
		<div
			id={listboxId}
			role="listbox"
			aria-label={t({ message: "Commands" })}
			className="relative z-50 w-full overflow-hidden rounded-2xl border border-border bg-popover text-popover-foreground shadow-[0_6px_24px_-10px_rgba(0,0,0,0.3)]"
		>
			<div ref={listRef} className="scroll-fade max-h-96 overflow-y-auto p-1.5">
				{runs.map((run, runIndex) => {
					const headingId = `${listboxId}-group-${runIndex}`;
					return (
						<div key={run.commands[0]?.id} role="presentation">
							{runIndex > 0 && (
								<div aria-hidden className="mx-1 my-0.5 h-px bg-border" />
							)}
							{run.group && (
								<p
									id={headingId}
									aria-hidden
									className="px-3 pt-2.5 pb-1 text-[13px] text-muted-foreground"
								>
									{run.group}
								</p>
							)}
							{/* biome-ignore lint/a11y/useSemanticElements: options in a listbox group under role=group; a fieldset is for form controls */}
							<div
								role="group"
								aria-labelledby={run.group ? headingId : undefined}
							>
								{run.commands.map((command, offset) => {
									const index = run.start + offset;
									const selected = index === selectedIndex;
									return (
										// biome-ignore lint/a11y/useKeyWithClickEvents: keyboard handled by the editor
										// biome-ignore lint/a11y/useFocusableInteractive: focus stays in the editor; listbox is virtual
										<div
											key={command.id}
											id={optionId(listboxId, index)}
											role="option"
											data-index={index}
											aria-selected={selected}
											className={cn(
												"flex cursor-pointer select-none items-center gap-2.5 rounded-[10px] px-3 py-[5px] text-[15px] leading-[21px] transition-colors",
												offset === 0 && run.group && "scroll-mt-9",
												selected
													? "bg-accent text-accent-foreground"
													: "text-foreground",
											)}
											onMouseMove={() => onHighlight(index)}
											onMouseDown={(event) => event.preventDefault()}
											onClick={() => onSelect(command)}
										>
											<span className="flex size-5 shrink-0 items-center justify-center text-muted-foreground [&_svg]:size-4">
												{command.icon ?? <SlashSquareIcon />}
											</span>
											<span className="flex min-w-0 flex-1 items-center gap-2.5 overflow-hidden">
												<span className="shrink-0 font-medium">
													{command.title}
												</span>
												{command.hint && (
													<span className="max-w-[40%] shrink-0 truncate text-muted-foreground">
														{command.hint}
													</span>
												)}
												{command.description && (
													<span className="min-w-0 truncate text-muted-foreground">
														{command.description}
													</span>
												)}
											</span>
											{command.rightIcon && (
												<span className="flex size-5 shrink-0 items-center justify-center text-muted-foreground">
													{command.rightIcon}
												</span>
											)}
										</div>
									);
								})}
							</div>
						</div>
					);
				})}
			</div>
		</div>
	);
}
