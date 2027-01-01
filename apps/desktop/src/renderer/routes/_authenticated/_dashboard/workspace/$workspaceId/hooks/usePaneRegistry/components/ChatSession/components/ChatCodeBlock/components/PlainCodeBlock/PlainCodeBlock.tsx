import { useLingui } from "@lingui/react/macro";
import { cn } from "@superset/ui/utils";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useCopyToClipboard } from "renderer/hooks/useCopyToClipboard";
import {
	useSetWrapCodeBlocks,
	useWrapCodeBlocks,
} from "renderer/stores/markdown-preferences";
import { useIsCodeFenceIncomplete } from "streamdown";
import { CopyControl } from "../../../CopyButton";
import { CODE_CARD_CLASSNAME, FENCE_BUTTON_CLASSNAME } from "../../constants";
import type { Fence } from "../../utils/fencedCode";
import { languageDisplay } from "../../utils/languageDisplay";
import { FenceCode } from "../FenceCode";
import { FenceHeader } from "../FenceHeader";
import { WrapLinesButton } from "../WrapLinesButton";

export function PlainCodeBlock({
	fence,
	text,
	actions,
	preview,
}: {
	fence: Fence;
	text: string;
	actions?: ReactNode;
	preview?: ReactNode;
}) {
	const { t } = useLingui();
	const wrap = useWrapCodeBlocks();
	const setWrap = useSetWrapCodeBlocks();
	const showSource = !preview;
	const incomplete = useIsCodeFenceIncomplete();
	const clipboard = useCopyToClipboard(1500);
	const body = useRef<HTMLDivElement>(null);
	const [long, setLong] = useState(false);
	useEffect(() => {
		const element = body.current;
		if (!element || incomplete || !showSource) return;
		const viewport =
			element.closest("[data-chat-viewport]") ?? document.documentElement;
		const observer = new ResizeObserver(() => {
			const height = viewport.clientHeight;
			setLong(height > 0 && element.offsetHeight > height / 2);
		});
		observer.observe(element);
		observer.observe(viewport);
		return () => observer.disconnect();
	}, [incomplete, showSource]);
	const label =
		!fence.file && languageDisplay(fence.language).label === null
			? t({ message: "Copy text" })
			: t({ message: "Copy code" });
	const copy = { label, text, clipboard };
	return (
		<div
			className={cn("mb-2 overflow-hidden", CODE_CARD_CLASSNAME)}
			data-chat-code-block={fence.language ?? ""}
		>
			<FenceHeader
				actions={
					<>
						{actions}
						{showSource && <WrapLinesButton onChange={setWrap} wrap={wrap} />}
						{!incomplete && (
							<CopyControl {...copy} className={FENCE_BUTTON_CLASSNAME} />
						)}
					</>
				}
				fence={fence}
			/>
			{preview || (
				<div ref={body}>
					<FenceCode fence={fence} text={text} wrap={wrap} />
				</div>
			)}
			{showSource && long && !incomplete && (
				<div className="chat-code-end flex justify-end px-2 py-1">
					<CopyControl {...copy} showLabel />
				</div>
			)}
		</div>
	);
}
