import { useLingui } from "@lingui/react/macro";
import {
	HEADER_TAB_CLOSE_CLASS,
	headerTabClassName,
} from "@superset/ui/lib/header-controls";
import { OverflowFadeText } from "@superset/ui/overflow-fade-text";
import { cn } from "@superset/ui/utils";
import type { ReactNode } from "react";
import { LuX } from "react-icons/lu";

interface ThreadTabProps {
	title: string;
	/** The title and what goes on in the thread, for a screen reader. */
	label: string;
	icon: ReactNode;
	isActive: boolean;
	/** The keyboard is in the side panel. */
	isDimmed: boolean;
	isUnread: boolean;
	onShow: () => void;
	/** Absent for the main conversation, which stays. */
	onClose?: () => void;
}

export function ThreadTab({
	title,
	label,
	icon,
	isActive,
	isDimmed,
	isUnread,
	onShow,
	onClose,
}: ThreadTabProps) {
	const { t } = useLingui();
	return (
		<div
			data-open-tab={isActive || undefined}
			onAuxClick={(event) => {
				if (event.button !== 1 || !onClose) return;
				event.preventDefault();
				onClose();
			}}
			className={cn(
				headerTabClassName(isActive),
				"ph-mask group relative max-w-[200px] scroll-mx-6",
				isActive || !onClose
					? "shrink-0"
					: "min-w-[calc-size(max-content,min(size,120px))] shrink",
				isActive && isDimmed && "text-muted-foreground",
			)}
		>
			<button
				type="button"
				title={title}
				aria-label={label}
				aria-current={isActive ? "page" : undefined}
				onClick={onShow}
				className={cn(
					"flex h-full min-w-0 flex-1 items-center gap-1.5 rounded-md px-2.5 text-left",
					isUnread && "font-semibold text-foreground",
				)}
			>
				{icon}
				<OverflowFadeText>{title}</OverflowFadeText>
				{!onClose && isUnread && (
					<span
						aria-hidden="true"
						className="size-1.5 shrink-0 rounded-full bg-foreground"
					/>
				)}
			</button>
			{onClose && (
				<span className="pointer-events-none absolute inset-y-0 right-0 flex w-10 items-center justify-end rounded-r-md bg-linear-to-l from-60% from-[var(--header-tab-selected,var(--card))] to-transparent pr-1.5 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">
					<button
						type="button"
						aria-label={t({ message: `Close ${title}` })}
						onClick={onClose}
						className={cn(HEADER_TAB_CLOSE_CLASS, "pointer-events-auto")}
					>
						<LuX className="size-3" />
					</button>
				</span>
			)}
		</div>
	);
}
