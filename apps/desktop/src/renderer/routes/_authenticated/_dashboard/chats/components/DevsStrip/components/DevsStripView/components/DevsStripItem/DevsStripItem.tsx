import { useLingui } from "@lingui/react/macro";
import type { ChatRow } from "@superset/chats-core";
import { cn } from "@superset/ui/utils";
import { memo } from "react";
import { ChatFace } from "../../../../../ChatFace";

const FACE_SIZE = 40;

interface DevsStripItemProps {
	row: ChatRow;
	isWorking: boolean;
	onOpen: (chatId: string) => void;
}

/**
 * One Dev in the strip: a round face over its name. The ring takes the accent
 * colour while the chat needs the viewer; a dot shows the Dev at work.
 */
export const DevsStripItem = memo(function DevsStripItem({
	row,
	isWorking,
	onOpen,
}: DevsStripItemProps) {
	const { t } = useLingui();
	const needsYou = row.unread > 0 || !!row.asking;
	return (
		<button
			type="button"
			title={row.asking ?? row.title}
			onClick={() => onOpen(row.chat.id)}
			className="flex w-14 shrink-0 flex-col items-center gap-1 rounded-lg pt-1.5 pb-1 transition-colors hover:bg-fill-hover"
		>
			<span
				className={cn(
					"relative rounded-full border-2 p-0.5",
					needsYou ? "border-highlight" : "border-border",
				)}
			>
				<span className="block overflow-hidden rounded-full">
					<ChatFace chat={row.chat} size={FACE_SIZE} />
				</span>
				{isWorking && (
					<output
						aria-label={t({ message: "Working" })}
						className="absolute right-0 bottom-0 size-2.5 rounded-full border-2 border-background bg-highlight motion-safe:animate-pulse"
					/>
				)}
			</span>
			<span
				className={cn(
					"w-full truncate px-0.5 text-center text-[11px] leading-4",
					needsYou ? "font-semibold" : "text-muted-foreground",
				)}
			>
				{row.title}
			</span>
		</button>
	);
});
