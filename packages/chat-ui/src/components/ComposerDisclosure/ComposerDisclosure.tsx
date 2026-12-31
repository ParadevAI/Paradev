"use client";

import { isImeComposing } from "@superset/ui/lib/keyboard";
import { ChevronDown, ChevronUp } from "lucide-react";
import { type ReactNode, useId, useRef } from "react";

export type ComposerDisclosureProps = {
	title: string;
	expandedTitle?: ReactNode;
	icon?: ReactNode;
	collapsedActions?: ReactNode;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	children: ReactNode;
};

export function ComposerDisclosure({
	title,
	expandedTitle,
	icon,
	collapsedActions,
	open,
	onOpenChange,
	children,
}: ComposerDisclosureProps) {
	const id = useId();
	const trigger = useRef<HTMLButtonElement>(null);
	const Chevron = open ? ChevronDown : ChevronUp;

	return (
		<fieldset
			aria-label={title}
			className="min-w-0 rounded-xl border border-border/60 bg-card"
			onKeyDown={(event) => {
				if (
					!open ||
					event.key !== "Escape" ||
					event.defaultPrevented ||
					isImeComposing(event.nativeEvent)
				)
					return;
				event.preventDefault();
				event.stopPropagation();
				onOpenChange(false);
				trigger.current?.focus({ preventScroll: true });
			}}
		>
			<div className="relative flex items-center pr-10">
				<button
					type="button"
					ref={trigger}
					aria-controls={id}
					aria-expanded={open}
					aria-label={title}
					title={title}
					onClick={() => onOpenChange(!open)}
					className="flex min-w-0 flex-1 items-center gap-2 rounded-lg py-2 pl-3 pr-2 text-left text-[13px] text-muted-foreground hover:text-foreground focus-visible:outline-ring"
				>
					{icon}
					<span className="min-w-0 flex-1 truncate">
						{open ? (expandedTitle ?? title) : title}
					</span>
					<span
						aria-hidden="true"
						className="absolute inset-y-0 right-0 flex w-10 items-center justify-center"
						data-slot="disclosure-chevron"
					>
						<Chevron className="size-4" />
					</span>
				</button>
				{!open && collapsedActions}
			</div>
			<div id={id} hidden={!open}>
				{children}
			</div>
		</fieldset>
	);
}
