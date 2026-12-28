import type { AgentMessage } from "@superset/chat/protocol";
import { isImageAttachment } from "@superset/chat/protocol";
import { MarkdownView } from "../../../MarkdownView";
import { AttachmentRail } from "../AttachmentRail";
import { useBlockFading } from "./hooks/useBlockFading";
import { usePacedText } from "./hooks/usePacedText";

export function AgentMessageRow({
	item,
	pagesShownEarlier,
	text,
}: {
	item: AgentMessage;
	text: string;
	/** Slugs of the pages an earlier message of the turn already shows a card for. */
	pagesShownEarlier?: string | undefined;
}) {
	const streaming = item.completedAtMs === undefined;
	const paced = usePacedText(text, streaming);
	const fading = useBlockFading(streaming || paced.revealing);

	const images = (item.attachments ?? [])
		.filter(isImageAttachment)
		.map((image) => ({ owner: item.id, image }));

	return (
		<div className="flex flex-col gap-1">
			<div className="min-w-0" data-reply-id={item.id}>
				<MarkdownView
					className="text-foreground"
					fading={fading}
					final={!streaming && !paced.revealing}
					findItemId={item.id}
					pageCards
					pagesShownEarlier={pagesShownEarlier}
					text={paced.text}
				/>
			</div>
			{images.length > 0 && <AttachmentRail className="mt-1" images={images} />}
		</div>
	);
}
