import { useLingui } from "@lingui/react/macro";
import { cn } from "@superset/ui/utils";
import type { ReactNode } from "react";
import { LuChevronRight, LuX } from "react-icons/lu";

interface SidePanelHeaderProps {
	parent: ReactNode;
	parentClassName?: string;
	title: string;
	onParent: () => void;
	/** Shown at the right, before close. */
	children?: ReactNode;
	onClose: () => void;
}

export function SidePanelHeader({
	parent,
	parentClassName,
	title,
	onParent,
	children,
	onClose,
}: SidePanelHeaderProps) {
	const { t } = useLingui();
	return (
		<header className="flex h-12 shrink-0 items-center gap-1 pr-3 pl-2.5">
			<nav
				aria-label={t({ message: "Breadcrumb" })}
				className="flex min-w-0 flex-1 items-center text-sm"
			>
				<button
					type="button"
					onClick={onParent}
					className={cn(
						"flex h-7 shrink-0 items-center gap-2 rounded-md px-1.5 text-muted-foreground hover:bg-fill-hover hover:text-foreground",
						parentClassName,
					)}
				>
					{parent}
				</button>
				<LuChevronRight
					aria-hidden="true"
					className="mx-0.5 size-3.5 shrink-0 text-muted-foreground"
				/>
				<span
					aria-current="page"
					title={title}
					className="min-w-0 truncate px-1.5 font-medium"
				>
					{title}
				</span>
			</nav>
			{children}
			<button
				type="button"
				aria-label={t({ message: "Close" })}
				onClick={onClose}
				className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-fill-hover hover:text-foreground"
			>
				<LuX className="size-4" />
			</button>
		</header>
	);
}
