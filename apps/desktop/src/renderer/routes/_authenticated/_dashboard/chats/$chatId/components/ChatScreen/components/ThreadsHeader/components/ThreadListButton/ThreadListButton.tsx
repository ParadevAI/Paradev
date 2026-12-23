import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { threadStatus, threadsOf } from "@superset/chats-core";
import { useFormat } from "@superset/i18n/react";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import {
	HEADER_ICON_STROKE_WIDTH,
	headerTabClassName,
} from "@superset/ui/lib/header-controls";
import { Popover, PopoverContent, PopoverTrigger } from "@superset/ui/popover";
import { cn } from "@superset/ui/utils";
import { LuLoaderCircle, LuMessagesSquare } from "react-icons/lu";
import { TOGGLES_THREAD_LIST } from "../../../../../../providers/WorkspacePreviewProvider";
import { ThreadList, type ThreadListProps } from "./components/ThreadList";

interface ThreadListButtonProps extends ThreadListProps {
	isOpen: boolean;
	onOpenChange: (isOpen: boolean) => void;
}

/** How many threads run now; opens the list of the chat's threads. */
export function ThreadListButton({
	isOpen,
	onOpenChange,
	onOpen,
	...list
}: ThreadListButtonProps) {
	const { t } = useLingui();
	const { formatNumber } = useFormat();
	const { state, chat } = list;
	const threads = threadsOf(state, chat.id);
	const running = threads.filter(
		(thread) => threadStatus(state, thread) === "running",
	).length;
	const needsYou = threads.some(
		(thread) => threadStatus(state, thread) === "needsYou",
	);
	const calls = needsYou || threads.some((thread) => thread.unread > 0);
	const label = [
		running > 0
			? t({
					message: plural(running, {
						one: "# thread running",
						other: "# threads running",
					}),
				})
			: t({ message: "Threads" }),
		needsYou
			? t({ message: "needs you", context: "threads" })
			: calls
				? t({ message: "unread", context: "threads" })
				: null,
	]
		.filter(Boolean)
		.join(", ");
	return (
		<Popover open={isOpen} onOpenChange={onOpenChange}>
			<PopoverTrigger asChild>
				<button
					type="button"
					aria-label={label}
					title={label}
					className={cn(
						headerTabClassName(isOpen),
						"no-drag relative gap-1.5 px-2",
						// Room for the dot beside the count.
						running > 0 && calls && "pr-3.5",
					)}
				>
					{running > 0 ? (
						<>
							<SpinningIcon
								icon={LuLoaderCircle}
								className="size-3.5 animate-spin"
							/>
							<span className="tabular-nums">{formatNumber(running)}</span>
						</>
					) : (
						<LuMessagesSquare
							className="size-4"
							strokeWidth={HEADER_ICON_STROKE_WIDTH}
						/>
					)}
					{calls && (
						<span
							aria-hidden="true"
							className={cn(
								"absolute top-1 right-1 size-1.5 rounded-full",
								needsYou ? "bg-highlight" : "bg-foreground",
							)}
						/>
					)}
				</button>
			</PopoverTrigger>
			<PopoverContent
				aria-label={t({ message: "Threads" })}
				align="end"
				collisionPadding={12}
				onOpenAutoFocus={(event) => {
					event.preventDefault();
					(event.currentTarget as HTMLElement).focus({ preventScroll: true });
				}}
				onInteractOutside={(event) => {
					if ((event.target as Element).closest(`[${TOGGLES_THREAD_LIST}]`))
						event.preventDefault();
				}}
				className="max-h-(--radix-popover-content-available-height) w-[380px] overflow-y-auto p-1.5"
			>
				<ThreadList
					{...list}
					onOpen={(threadId) => {
						onOpenChange(false);
						onOpen(threadId);
					}}
				/>
			</PopoverContent>
		</Popover>
	);
}
