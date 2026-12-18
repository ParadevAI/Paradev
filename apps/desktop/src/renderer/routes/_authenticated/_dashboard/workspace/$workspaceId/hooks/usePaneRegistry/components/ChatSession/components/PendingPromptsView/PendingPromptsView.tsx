import type { UserContent, UserMessage } from "@superset/chat/protocol";
import { cn } from "@superset/ui/utils";
import { type ReactNode, useMemo } from "react";
import {
	CHAT_COLUMN_CLASSNAME,
	CHAT_SCROLLER_GUTTER_CLASSNAME,
} from "../../constants";
import { UserMessageRow } from "../Transcript/components/UserMessageRow";
import { ChatImageGalleryProvider } from "../Transcript/providers/ChatImageGalleryProvider";
import { itemGalleryImages } from "../Transcript/utils/galleryImages";

export function PendingPromptsView({
	prompts,
	status,
}: {
	prompts: readonly UserContent[][];
	status?: ReactNode;
}) {
	const items = useMemo(
		() =>
			prompts.map(
				(content, index): UserMessage => ({
					id: `pending-prompt-${index}`,
					kind: "user_message",
					startedAtMs: Date.now(),
					content,
				}),
			),
		[prompts],
	);
	const gallery = useMemo(
		() => items.flatMap((item) => itemGalleryImages([item])),
		[items],
	);
	return (
		<ChatImageGalleryProvider images={gallery}>
			<div
				className={cn(
					"min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable_both-edges]",
					CHAT_SCROLLER_GUTTER_CLASSNAME,
				)}
			>
				<div className={cn(CHAT_COLUMN_CLASSNAME, "flex flex-col pt-4 pb-8")}>
					{items.map((item) => (
						<div className="px-4 pb-1" key={item.id}>
							<UserMessageRow
								harness={undefined}
								item={item}
								pending={!status}
							/>
						</div>
					))}
					{status && <div className="px-4 pb-1">{status}</div>}
				</div>
			</div>
		</ChatImageGalleryProvider>
	);
}
