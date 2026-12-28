import { Trans } from "@lingui/react/macro";
import type { Chat } from "@superset/chats-core";
import { Button } from "@superset/ui/button";
import { LuPencil } from "react-icons/lu";
import { ChatFace } from "../../../../../components/ChatFace";

interface ChatIdentityProps {
	chat: Chat;
	title: string;
	description?: string;
	/** Opens the chat's settings; absent when the viewer may not change them. */
	onEdit?: () => void;
}

/** The top of the side panel's home: the chat's face and name, and its Edit button. */
export function ChatIdentity({
	chat,
	title,
	description,
	onEdit,
}: ChatIdentityProps) {
	return (
		<div className="flex flex-col items-center gap-2 px-4 text-center">
			<ChatFace chat={chat} size={60} />
			<h2 className="max-w-full truncate font-semibold text-[22px] leading-tight tracking-[-0.02em]">
				{title}
			</h2>
			{description && (
				<p className="text-muted-foreground text-sm">{description}</p>
			)}
			{onEdit && (
				<Button size="xs" variant="outline" onClick={onEdit}>
					<LuPencil className="size-3" />
					<Trans>Edit</Trans>
				</Button>
			)}
		</div>
	);
}
