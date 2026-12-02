import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { Popover, PopoverAnchor, PopoverContent } from "@superset/ui/popover";
import { type RefObject, useEffect, useMemo } from "react";
import { useCopyToClipboard } from "renderer/hooks/useCopyToClipboard";
import type { ReplySelection } from "../../utils/replySelection";

const ACTION_CLASSNAME = "rounded-none px-2.5 font-normal transition-colors";
const COPIED_MS = 900;
const EDGE_PX = 8;

export function ReplySelectionToolbar({
	ref,
	anchor,
	boundary,
	text,
	onAddToChat,
	onCopied,
}: {
	ref: RefObject<HTMLDivElement | null>;
	anchor: ReplySelection["anchor"];
	boundary: HTMLElement;
	text: string;
	onAddToChat: () => void;
	onCopied: () => void;
}) {
	const { t } = useLingui();
	const { copied, copyToClipboard } = useCopyToClipboard();
	useEffect(() => {
		if (!copied) return;
		const timer = setTimeout(onCopied, COPIED_MS);
		return () => clearTimeout(timer);
	}, [copied, onCopied]);
	const anchorRef = useMemo(
		() => ({
			current: {
				getBoundingClientRect: anchor.getBoundingClientRect,
				contextElement: boundary,
			},
		}),
		[anchor, boundary],
	);

	return (
		<Popover open>
			<PopoverAnchor virtualRef={anchorRef} />
			<PopoverContent
				aria-label={t({ message: "Selection actions" })}
				className="flex w-auto items-stretch divide-x divide-border overflow-hidden rounded-lg p-0"
				collisionBoundary={boundary}
				collisionPadding={EDGE_PX}
				hideWhenDetached
				onCloseAutoFocus={(event) => event.preventDefault()}
				onMouseDown={(event) => event.preventDefault()}
				onOpenAutoFocus={(event) => event.preventDefault()}
				ref={ref}
				role="toolbar"
				side="top"
				sideOffset={EDGE_PX}
			>
				<Button
					className={ACTION_CLASSNAME}
					onClick={onAddToChat}
					size="xs"
					variant="ghost"
				>
					<Trans>Add to chat</Trans>
				</Button>
				<Button
					className={ACTION_CLASSNAME}
					onClick={() => {
						copyToClipboard(text).catch((error: unknown) => {
							console.error("[chat] copy failed", error);
						});
					}}
					size="xs"
					variant="ghost"
				>
					{copied ? <Trans>Copied</Trans> : <Trans>Copy</Trans>}
				</Button>
			</PopoverContent>
		</Popover>
	);
}
