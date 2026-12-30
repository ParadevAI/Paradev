import { useLingui } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
import { Button } from "@superset/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@superset/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import { cn } from "@superset/ui/utils";
import { FaGithub } from "react-icons/fa";
import {
	LuCheck,
	LuChevronRight,
	LuClock,
	LuCopy,
	LuMonitor,
} from "react-icons/lu";
import { useCopyToClipboard } from "renderer/hooks/useCopyToClipboard";
import type { DashboardSidebarGithubHold } from "../../types";

interface DashboardSidebarGithubNoticeProps {
	status: DashboardSidebarGithubHold;
	placement: "projects" | "rail" | "row";
}

/**
 * Says why PR chips stopped updating. The host keeps every existing link
 * through a GitHub rate limit, outage, or rejected credential but cannot
 * detect new pull requests, which otherwise reads as "PRs stopped showing
 * up" with nothing to explain it (SUPER-2107).
 */
export function DashboardSidebarGithubNotice({
	status,
	placement,
}: DashboardSidebarGithubNoticeProps) {
	const { formatDateTime } = useFormat();
	const { t } = useLingui();
	const { copyToClipboard, copied, failed } = useCopyToClipboard();
	const inHeader = placement === "projects";
	const until = formatDateTime(status.until, { timeStyle: "short" });
	const title = {
		"rate-limited": t({ message: "GitHub rate limit reached" }),
		unreachable: t({ message: "GitHub unreachable" }),
		auth: t({ message: "GitHub sign-in needed" }),
	}[status.reason];
	const label =
		status.reason === "unreachable"
			? t({ message: "PR updates paused" })
			: title;
	const host = status.isLocalHost
		? t({ message: "This machine" })
		: (status.hostName ?? status.machineId.slice(0, 8));
	const when =
		status.reason === "rate-limited"
			? t({ message: `Resets at ${until}` })
			: t({ message: `Retrying at ${until}` });
	const details = [title, host, when, status.detail].filter(Boolean).join("\n");
	return (
		<Popover>
			<Tooltip delayDuration={300}>
				<TooltipTrigger asChild>
					<PopoverTrigger asChild>
						<button
							type="button"
							aria-label={label}
							onClick={(event) => event.stopPropagation()}
							onKeyDown={(event) => event.stopPropagation()}
							className={cn(
								"flex h-7 shrink-0 items-center gap-2 rounded-md text-[13px] text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-accent aria-expanded:text-foreground",
								inHeader && "size-6 justify-center",
								placement === "rail" && "mx-auto mt-1 w-8 justify-center",
								placement === "row" &&
									"mx-2 mt-1 w-[calc(100%-1rem)] px-2 text-left",
							)}
						>
							<span className="relative shrink-0">
								<FaGithub className="size-3" aria-hidden="true" />
								<span className="absolute -bottom-0.5 -right-0.5 size-[7px] rounded-full border border-sidebar bg-amber-500 dark:bg-amber-400" />
							</span>
							{placement === "row" && (
								<>
									<span className="min-w-0 flex-1 truncate">{label}</span>
									<LuChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
								</>
							)}
						</button>
					</PopoverTrigger>
				</TooltipTrigger>
				<TooltipContent
					side="right"
					className="flex flex-col gap-0.5 [overflow-wrap:anywhere]"
				>
					<span className="text-foreground">{title}</span>
					<span>
						{host} · {when}
					</span>
				</TooltipContent>
			</Tooltip>
			<PopoverContent
				aria-label={title}
				onMouseDown={(event) => event.stopPropagation()}
				onTouchStart={(event) => event.stopPropagation()}
				onClick={(event) => event.stopPropagation()}
				onKeyDown={(event) => event.stopPropagation()}
				side="right"
				align="start"
				sideOffset={8}
				collisionPadding={8}
				className="flex w-72 max-w-[calc(100vw-1rem)] flex-col gap-2 p-3 text-xs text-muted-foreground [overflow-wrap:anywhere]"
			>
				<div className="text-[13px] font-medium text-foreground">{title}</div>
				<div className="flex items-start gap-2">
					<LuMonitor className="mt-px size-3.5 shrink-0" />
					{host}
				</div>
				<div className="flex items-center gap-2">
					<LuClock className="size-3.5 shrink-0" />
					{when}
				</div>
				{status.reason === "auth" && (
					<p className="select-text text-foreground">
						{t({ message: `Run "gh auth login" or set GITHUB_TOKEN` })}
					</p>
				)}
				{status.detail && (
					<code className="select-text rounded-md bg-muted px-2 py-1.5 text-[11px] leading-4 text-foreground">
						{status.detail}
					</code>
				)}
				<Button
					size="xs"
					variant="ghost"
					className="-mx-2 -mb-1 self-start"
					aria-live="polite"
					onClick={() => {
						void copyToClipboard(details).catch(() => {});
					}}
				>
					{copied ? <LuCheck /> : <LuCopy />}
					{copied
						? t({ message: "Copied" })
						: failed
							? t({ message: "Copy failed" })
							: t({ message: "Copy error details" })}
				</Button>
			</PopoverContent>
		</Popover>
	);
}
