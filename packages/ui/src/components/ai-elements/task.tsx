"use client";

import { ChevronDownIcon, SearchIcon } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "../ui/collapsible";

export type TaskItemFileProps = ComponentProps<"div">;

export const TaskItemFile = ({
	children,
	className,
	...props
}: TaskItemFileProps) => (
	<div
		className={cn(
			"inline-flex items-center gap-1 rounded-md border bg-secondary px-1.5 py-0.5 text-foreground text-xs",
			className,
		)}
		{...props}
	>
		{children}
	</div>
);

export type TaskItemProps = ComponentProps<"div">;

export const TaskItem = ({ children, className, ...props }: TaskItemProps) => (
	<div className={cn("text-muted-foreground text-sm", className)} {...props}>
		{children}
	</div>
);

export type TaskProps = ComponentProps<typeof Collapsible>;

export const Task = ({
	defaultOpen = false,
	className,
	...props
}: TaskProps) => (
	<Collapsible className={cn(className)} defaultOpen={defaultOpen} {...props} />
);

export type TaskTriggerProps = ComponentProps<typeof CollapsibleTrigger> & {
	title: string;
};

export const TaskTrigger = ({
	children,
	className,
	title,
	...props
}: TaskTriggerProps) => (
	<CollapsibleTrigger asChild className={cn("group", className)} {...props}>
		{children ?? (
			<button
				type="button"
				className="flex w-full cursor-pointer items-center gap-2 rounded-md text-left text-muted-foreground text-sm outline-none transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
			>
				<SearchIcon className="size-4 shrink-0" />
				<span className="min-w-0 text-sm [overflow-wrap:anywhere]">
					{title}
				</span>
				<ChevronDownIcon className="size-4 shrink-0 transition-transform group-data-[state=open]:rotate-180" />
			</button>
		)}
	</CollapsibleTrigger>
);

export type TaskContentProps = ComponentProps<typeof CollapsibleContent>;

export const TaskContent = ({
	children,
	className,
	...props
}: TaskContentProps) => (
	<CollapsibleContent
		className={cn(
			"data-[state=closed]:fade-out-0 data-[state=closed]:slide-out-to-top-2 data-[state=open]:slide-in-from-top-2 text-popover-foreground outline-none data-[state=closed]:animate-out data-[state=open]:animate-in",
			className,
		)}
		{...props}
	>
		<div className="mt-4 space-y-2 border-muted border-l-2 pl-4">
			{children}
		</div>
	</CollapsibleContent>
);
