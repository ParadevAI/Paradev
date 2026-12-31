import { useLingui } from "@lingui/react/macro";
import { Popover, PopoverContent, PopoverTrigger } from "@superset/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import { useState } from "react";
import { LuCirclePause } from "react-icons/lu";
import type { ArchiveCleanupReason } from "renderer/hooks/host-service/useArchivedWorkspaceRetention";

function useCleanupMessage(reason: ArchiveCleanupReason) {
	const { t } = useLingui();
	switch (reason) {
		case "nested-repository":
			return {
				label: t({ message: "Nested repository" }),
				detail: t({
					message:
						"Git can’t save a nested repository or submodule with the rest of this workspace.",
				}),
			};
		case "uncommitted-changes":
			return {
				label: t({ message: "Uncommitted changes" }),
				detail: t({
					message:
						"This session has uncommitted changes. Restore it to review them.",
				}),
			};
		case "local-commits":
			return {
				label: t({ message: "Local commits" }),
				detail: t({
					message:
						"This session has local commits. Even the initial commit counts.",
				}),
			};
		default:
			return {
				label: t({ message: "Cleanup failed" }),
				detail: t({
					message: "This device couldn’t finish cleanup. It will try again.",
				}),
			};
	}
}

export function ArchiveCleanupNotice({
	reason,
}: {
	reason: ArchiveCleanupReason;
}) {
	const { t } = useLingui();
	const [open, setOpen] = useState(false);
	const { label, detail } = useCleanupMessage(reason);
	const heading = t({ message: "Automatic deletion skipped" });
	return (
		<Popover open={open} onOpenChange={setOpen}>
			<Tooltip delayDuration={350}>
				<TooltipTrigger asChild>
					<PopoverTrigger
						type="button"
						aria-label={`${heading} · ${label}`}
						className="flex h-7 max-w-48 shrink-0 items-center gap-1.5 rounded-sm px-1.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-accent data-[state=open]:text-foreground"
					>
						<LuCirclePause
							aria-hidden
							className="size-3.5 shrink-0 text-amber-600 dark:text-amber-400"
						/>
						<span className="truncate @max-lg:sr-only">{label}</span>
					</PopoverTrigger>
				</TooltipTrigger>
				{!open && (
					<TooltipContent className="max-w-64 p-2">{detail}</TooltipContent>
				)}
			</Tooltip>
			<PopoverContent
				align="end"
				className="space-y-1 p-3 text-xs"
				aria-label={heading}
				onClick={(event) => event.stopPropagation()}
			>
				<p className="font-medium">{heading}</p>
				<p className="leading-relaxed text-muted-foreground">{detail}</p>
			</PopoverContent>
		</Popover>
	);
}
