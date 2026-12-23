import { Trans } from "@lingui/react/macro";
import type { Chat } from "@superset/chats-core";
import { ChatFace } from "renderer/routes/_authenticated/_dashboard/chats/components/ChatFace";

interface NewThreadIntroProps {
	chat: Chat;
	title: string;
}

export function NewThreadIntro({ chat, title }: NewThreadIntroProps) {
	return (
		<div className="my-auto flex flex-col items-center gap-2 px-8 py-12 text-center">
			<ChatFace chat={chat} size={52} className="mb-1" />
			<h2 className="max-w-full break-words font-semibold text-xl tracking-[-0.02em]">
				{chat.kind === "direct" ? (
					<Trans>New thread with {title}</Trans>
				) : (
					<Trans>New thread in {title}</Trans>
				)}
			</h2>
			<p className="max-w-[380px] text-muted-foreground text-sm">
				{chat.kind === "direct" ? (
					<Trans>
						{title} keeps its memory and rules, and starts with a clean
						conversation. It can work here while other threads run.
					</Trans>
				) : (
					<Trans>
						Everyone in the group sees this thread. Mention a Dev to ask it. It
						can work here while other threads run.
					</Trans>
				)}
			</p>
		</div>
	);
}
