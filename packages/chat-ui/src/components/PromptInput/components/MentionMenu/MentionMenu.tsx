"use client";

import { useLingui } from "@lingui/react/macro";
import { cn } from "@superset/ui/utils";
import { type ReactNode, useId } from "react";
import { useActiveDescendant } from "../../hooks/useActiveDescendant";
import { MentionList, type MentionListProps } from "../MentionList";

export type MentionMenuProps = Omit<MentionListProps, "listboxId"> & {
	header?: ReactNode;
	label?: string;
	activeDescendantOwner?: HTMLElement | null;
};

export function MentionMenu({
	className,
	header,
	label,
	activeDescendantOwner,
	...list
}: MentionMenuProps) {
	const { t } = useLingui();
	const listboxId = useId();
	useActiveDescendant(activeDescendantOwner, listboxId, list.selectedIndex);
	if (list.sections.length === 0) return null;
	return (
		<div
			{...(header ? { role: "dialog", "aria-label": label } : {})}
			className={cn(
				"relative z-50 w-full rounded-2xl bg-popover/95 p-1.5 shadow-xl ring-1 ring-border backdrop-blur-sm",
				className,
			)}
		>
			{header}
			<div
				id={listboxId}
				role="listbox"
				aria-label={label ?? t({ message: "Suggestions" })}
			>
				<MentionList {...list} listboxId={listboxId} />
			</div>
		</div>
	);
}
