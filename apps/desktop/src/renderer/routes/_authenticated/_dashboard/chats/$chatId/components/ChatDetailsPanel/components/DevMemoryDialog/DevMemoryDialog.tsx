import { Trans } from "@lingui/react/macro";
import { ChatMarkdown } from "@superset/chat-ui/ChatMarkdown";
import type { Dev } from "@superset/chats-core";
import { recordingMaskProps } from "@superset/shared/posthog-privacy";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@superset/ui/dialog";
import type { ReactNode } from "react";
import { LuLoaderCircle } from "react-icons/lu";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { DevFace } from "renderer/routes/_authenticated/_dashboard/chats/components/DevFace";

interface DevMemoryDialogProps {
	dev: Dev;
	chatId: string;
	onOpenChange: (open: boolean) => void;
}

function MemoryFile({
	title,
	hint,
	text,
}: {
	title: ReactNode;
	hint: ReactNode;
	text: string | null;
}) {
	return (
		<section className="flex flex-col gap-1">
			<h3 className="font-medium text-sm">{title}</h3>
			<p className="text-muted-foreground text-xs">{hint}</p>
			<div className="rounded-lg border border-border bg-fill-selected/40 px-3 py-2 text-sm [&_p]:my-1">
				{text?.trim() ? (
					<ChatMarkdown>{text}</ChatMarkdown>
				) : (
					<span className="text-muted-foreground">
						<Trans>Nothing yet.</Trans>
					</span>
				)}
			</div>
		</section>
	);
}

/** What a Dev has written down: its instructions, this chat's rules and, for its owner, what it knows about them. */
export function DevMemoryDialog({
	dev,
	chatId,
	onOpenChange,
}: DevMemoryDialogProps) {
	const memory = cloudTrpc.chats.devMemory.useQuery(
		{ groupId: chatId, devId: dev.id },
		{ staleTime: 0, refetchOnWindowFocus: false },
	);
	const name = dev.name;
	return (
		<Dialog open onOpenChange={onOpenChange}>
			<DialogContent {...recordingMaskProps} className="sm:max-w-lg">
				<DialogHeader>
					<DialogTitle className="flex items-center gap-2">
						<DevFace devId={dev.id} size={24} />
						<Trans>What {name} remembers</Trans>
					</DialogTitle>
					<DialogDescription>
						<Trans>
							{name} writes these notes itself, from what it is told. To change
							one, tell it in the chat.
						</Trans>
					</DialogDescription>
				</DialogHeader>
				<div className="flex max-h-[60vh] flex-col gap-4 overflow-y-auto">
					{memory.isPending && (
						<div className="flex justify-center py-6 text-muted-foreground">
							<SpinningIcon
								icon={LuLoaderCircle}
								className="size-5 animate-spin"
							/>
						</div>
					)}
					{memory.isError && (
						<p className="text-muted-foreground text-sm">
							<Trans>Couldn't read its notes. Try again in a moment.</Trans>
						</p>
					)}
					{memory.data?.available === false && (
						<p className="text-muted-foreground text-sm">
							<Trans>Its notes can't be read here yet.</Trans>
						</p>
					)}
					{memory.data?.available && (
						<>
							<MemoryFile
								title={<Trans>Its instructions</Trans>}
								hint={
									<Trans>
										What it is for and how to work. It follows these in every
										chat.
									</Trans>
								}
								text={memory.data.instructions}
							/>
							{memory.data.about !== undefined && (
								<MemoryFile
									title={<Trans>About you</Trans>}
									hint={
										<Trans>
											Private. It reads this only in your chat with it.
										</Trans>
									}
									text={memory.data.about}
								/>
							)}
							<MemoryFile
								title={<Trans>This chat's rules</Trans>}
								hint={<Trans>How this chat wants things done.</Trans>}
								text={memory.data.rules}
							/>
						</>
					)}
				</div>
			</DialogContent>
		</Dialog>
	);
}
