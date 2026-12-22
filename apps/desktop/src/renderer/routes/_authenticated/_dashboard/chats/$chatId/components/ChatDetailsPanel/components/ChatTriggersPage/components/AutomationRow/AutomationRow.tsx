import { Trans, useLingui } from "@lingui/react/macro";
import type { Dev } from "@superset/chats-core";
import { formatDateTime, formatRelativeTime } from "@superset/i18n/format";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { cn } from "@superset/ui/utils";
import { LuEllipsis, LuPause, LuPlay, LuTrash2 } from "react-icons/lu";
import { DevFace } from "renderer/routes/_authenticated/_dashboard/chats/components/DevFace";
import { TriggerLine } from "../../../../../TriggerLine";
import type { ChatAutomation } from "../../ChatTriggersPage";

type LastRun = NonNullable<ChatAutomation["lastRun"]>;

const RUN_DOT: Record<LastRun["status"], string> = {
	queued: "bg-muted-foreground/60",
	running: "bg-amber-500",
	succeeded: "bg-emerald-500",
	failed: "bg-destructive",
};

interface AutomationRowProps {
	automation: ChatAutomation;
	dev: Dev | undefined;
	meId: string;
	named: boolean;
	now: Date;
	/** A change to it is on its way. */
	isBusy: boolean;
	onPause: () => void;
	onResume: () => void;
	onDelete: () => void;
}

/** One automation of a Dev: what starts it, whose it is, and how its last run went. */
export function AutomationRow({
	automation,
	dev,
	meId,
	named,
	now,
	isBusy,
	onPause,
	onResume,
	onDelete,
}: AutomationRowProps) {
	const { t } = useLingui();
	const { name, enabled, triggers, triggerLabels, madeBy, lastRun, canChange } =
		automation;
	const maker = madeBy ? madeBy.name : (dev?.name ?? t({ message: "Dev" }));
	const when = lastRun ? formatRelativeTime(lastRun.at, now) : "";
	const runLine: Record<LastRun["status"], string> = {
		queued: t({ message: "Waiting to run" }),
		running: t({ message: "Running now" }),
		succeeded: t({ message: `Last run worked, ${when}` }),
		failed: t({ message: `Last run failed, ${when}` }),
	};
	return (
		<li
			aria-label={name}
			className="flex flex-col gap-1 rounded-lg px-2 py-2 hover:bg-fill-hover"
		>
			<div className="flex min-h-6 items-center gap-2">
				<span
					title={name}
					className={cn(
						"min-w-0 flex-1 truncate font-medium text-sm",
						!enabled && "text-muted-foreground",
					)}
				>
					{name}
				</span>
				<span
					className={cn(
						"shrink-0 rounded-full px-1.5 py-0.5 text-[11px] leading-none",
						enabled
							? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
							: "bg-fill-selected text-muted-foreground",
					)}
				>
					{enabled ? <Trans>Active</Trans> : <Trans>Paused</Trans>}
				</span>
				{canChange && (
					<DropdownMenu>
						<DropdownMenuTrigger
							disabled={isBusy}
							aria-label={t({ message: `Actions for ${name}` })}
							className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-fill-selected hover:text-foreground disabled:opacity-50 data-[state=open]:bg-fill-selected data-[state=open]:text-foreground"
						>
							<LuEllipsis className="size-4" />
						</DropdownMenuTrigger>
						<DropdownMenuContent align="end">
							{enabled ? (
								<DropdownMenuItem onSelect={onPause}>
									<LuPause className="size-4" />
									<Trans>Pause</Trans>
								</DropdownMenuItem>
							) : (
								<DropdownMenuItem onSelect={onResume}>
									<LuPlay className="size-4" />
									<Trans>Resume</Trans>
								</DropdownMenuItem>
							)}
							<DropdownMenuItem variant="destructive" onSelect={onDelete}>
								<LuTrash2 className="size-4" />
								<Trans>Delete</Trans>
							</DropdownMenuItem>
						</DropdownMenuContent>
					</DropdownMenu>
				)}
			</div>
			{triggers.map((trigger) => (
				<TriggerLine
					key={trigger.id}
					trigger={trigger}
					labels={triggerLabels}
				/>
			))}
			<span className="flex min-w-0 items-center gap-1.5 text-muted-foreground text-xs">
				<span
					aria-hidden="true"
					className={cn(
						"mx-[3px] size-1.5 shrink-0 rounded-full",
						lastRun ? RUN_DOT[lastRun.status] : "bg-muted-foreground/30",
					)}
				/>
				<span
					className="truncate"
					title={lastRun ? formatDateTime(lastRun.at) : undefined}
				>
					{lastRun ? runLine[lastRun.status] : <Trans>Has not run yet</Trans>}
				</span>
			</span>
			{lastRun?.error && (
				<p className="line-clamp-2 break-words pl-[18px] text-muted-foreground text-xs">
					{lastRun.error}
				</p>
			)}
			<span className="flex min-w-0 items-center gap-1.5 text-muted-foreground text-xs">
				{named && dev && (
					<>
						<DevFace devId={dev.id} size={14} className="-mx-px shrink-0" />
						{madeBy && (
							<>
								<span className="truncate">{dev.name}</span>
								<span aria-hidden="true">·</span>
							</>
						)}
					</>
				)}
				<span className="truncate">
					{madeBy?.id === meId ? (
						<Trans>Made by you</Trans>
					) : (
						<Trans>Made by {maker}</Trans>
					)}
				</span>
			</span>
		</li>
	);
}
