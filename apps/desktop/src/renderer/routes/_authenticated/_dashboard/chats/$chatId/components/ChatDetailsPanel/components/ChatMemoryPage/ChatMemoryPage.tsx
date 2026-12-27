import { Trans } from "@lingui/react/macro";
import type { Dev } from "@superset/chats-core";
import { DevMemory } from "./components/DevMemory";

interface ChatMemoryPageProps {
	/** The Devs shown whose memory the viewer may read. */
	devs: Dev[];
	chatId: string;
	/** Each section says whose memory it shows. */
	named: boolean;
}

/** What the chat's Devs remember, one after the other. */
export function ChatMemoryPage({ devs, chatId, named }: ChatMemoryPageProps) {
	if (devs.length === 0) {
		return (
			<p className="px-5 pt-6 text-center text-muted-foreground text-xs">
				<Trans>Only a Dev's owner can read what it remembers.</Trans>
			</p>
		);
	}
	return (
		<div className="flex flex-col gap-8 px-4 pb-8">
			{devs.map((dev) => (
				<DevMemory key={dev.id} dev={dev} chatId={chatId} named={named} />
			))}
		</div>
	);
}
