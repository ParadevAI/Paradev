"use client";

import { useLingui } from "@lingui/react/macro";
import { cn } from "@superset/ui/utils";
import { type ReactNode, useId } from "react";
import { useActiveDescendant } from "../../hooks/useActiveDescendant";
import type { MentionFailure } from "../../hooks/useMentionSources";
import { MentionList, type MentionListProps } from "../MentionList";

export type MentionMenuProps = Omit<MentionListProps, "listboxId"> & {
	header?: ReactNode;
	label?: string;
	activeDescendantOwner?: HTMLElement | null;
	failedProviders?: MentionFailure[];
};

export function MentionMenu({
	className,
	header,
	label,
	activeDescendantOwner,
	failedProviders,
	...list
}: MentionMenuProps) {
	const { t } = useLingui();
	const listboxId = useId();
	const isOpen = list.sections.length > 0;
	useActiveDescendant(
		isOpen ? activeDescendantOwner : null,
		listboxId,
		list.selectedIndex,
	);
	const failed =
		failedProviders ??
		list.sections
			.filter((section) => section.error != null)
			.map((section) => ({
				providerId: section.providerId,
				name: section.title || (label ?? ""),
			}));
	return (
		<>
			<output className="sr-only" aria-atomic="false" aria-relevant="additions">
				{failed.map(({ providerId, name }) => (
					<span key={providerId}>
						{t({ message: `${name}: search failed` })}{" "}
					</span>
				))}
			</output>
			{isOpen && (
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
			)}
		</>
	);
}
