"use client";

import { Button } from "@superset/ui/button";
import { Card } from "@superset/ui/card";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@superset/ui/collapsible";
import { isImeComposing } from "@superset/ui/lib/keyboard";
import { ChevronDown, ChevronUp } from "lucide-react";
import { type ReactNode, useRef } from "react";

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
	const trigger = useRef<HTMLButtonElement>(null);
	const Chevron = open ? ChevronDown : ChevronUp;

	return (
		<Collapsible
			asChild
			open={open}
			onOpenChange={onOpenChange}
			onKeyDown={(event) => {
				if (
					!open ||
					event.key !== "Escape" ||
					event.defaultPrevented ||
					isImeComposing(event)
				)
					return;
				event.preventDefault();
				event.stopPropagation();
				onOpenChange(false);
				trigger.current?.focus({ preventScroll: true });
			}}
		>
			<Card className="min-w-0 gap-0 border-border/60 py-0 shadow-none">
				<div className="relative flex items-center pr-10">
					<CollapsibleTrigger asChild>
						<Button
							ref={trigger}
							aria-label={title}
							title={title}
							variant="ghost"
							className="min-w-0 flex-1 text-left text-[13px] font-normal text-muted-foreground"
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
						</Button>
					</CollapsibleTrigger>
					{!open && collapsedActions}
				</div>
				<CollapsibleContent forceMount hidden={!open}>
					{children}
				</CollapsibleContent>
			</Card>
		</Collapsible>
	);
}
