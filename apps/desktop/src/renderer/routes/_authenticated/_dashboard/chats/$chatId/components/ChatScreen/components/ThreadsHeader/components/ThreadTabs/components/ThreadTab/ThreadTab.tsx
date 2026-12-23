import { useLingui } from "@lingui/react/macro";
import {
	HEADER_TAB_CLOSE_CLASS,
	headerTabClassName,
} from "@superset/ui/lib/header-controls";
import { OverflowFadeText } from "@superset/ui/overflow-fade-text";
import { cn } from "@superset/ui/utils";
import { type ReactNode, useEffect, useRef } from "react";
import { LuX } from "react-icons/lu";
import type { ThreadMark } from "../../../../../../hooks/useThreadTabItems";

interface ThreadTabProps {
	title: string;
	icon: ReactNode;
	isActive: boolean;
	mark: ThreadMark | null;
	onShow: () => void;
	/** Absent for the main conversation, which stays. */
	onClose?: () => void;
}

export function ThreadTab({
	title,
	icon,
	isActive,
	mark,
	onShow,
	onClose,
}: ThreadTabProps) {
	const { t } = useLingui();
	const tab = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (isActive)
			tab.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
	}, [isActive]);
	const label =
		mark === "needsYou"
			? t({ message: `${title}, needs you` })
			: mark === "unread"
				? t({ message: `${title}, unread` })
				: title;
	const dot = mark && (
		<span
			aria-hidden="true"
			className={cn(
				"size-1.5 shrink-0 rounded-full",
				mark === "needsYou" ? "bg-highlight" : "bg-foreground",
			)}
		/>
	);
	return (
		<div
			ref={tab}
			onAuxClick={(event) => {
				if (event.button !== 1 || !onClose) return;
				event.preventDefault();
				onClose();
			}}
			className={cn(
				headerTabClassName(isActive),
				"group no-drag relative min-w-0 max-w-[200px] shrink-0",
			)}
		>
			<button
				type="button"
				title={title}
				aria-label={label}
				aria-current={isActive ? "page" : undefined}
				onClick={onShow}
				className={cn(
					"flex h-full min-w-0 flex-1 items-center gap-1.5 rounded-md pl-2.5 text-left",
					onClose ? "pr-6" : "pr-2.5",
				)}
			>
				{icon}
				<OverflowFadeText>{title}</OverflowFadeText>
				{!onClose && dot}
			</button>
			{onClose && (
				<span className="absolute right-1.5 flex size-4 items-center justify-center">
					{dot && (
						<span className="flex group-hover:opacity-0 group-focus-within:opacity-0">
							{dot}
						</span>
					)}
					<button
						type="button"
						aria-label={t({ message: `Close ${title}` })}
						onClick={onClose}
						className={cn(
							HEADER_TAB_CLOSE_CLASS,
							"absolute inset-0 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100",
						)}
					>
						<LuX className="size-3" />
					</button>
				</span>
			)}
		</div>
	);
}
