import { useLingui } from "@lingui/react/macro";
import {
	HtmlPreviewDialog,
	HtmlPreviewFrame,
	type PreviewZoom,
	previewDocument,
	ZoomMenu,
} from "@superset/chat-ui/HtmlPreview";
import { ViewToggle } from "@superset/chat-ui/ViewToggle";
import { htmlPreviewUrl } from "@superset/shared/html-preview";
import { Maximize2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useIsCodeFenceIncomplete } from "streamdown";
import { FENCE_BUTTON_CLASSNAME } from "../../constants";
import type { Fence } from "../../utils/fencedCode";
import { FenceButton } from "../FenceButton";
import { PlainCodeBlock } from "../PlainCodeBlock";

type View = "preview" | "code";

/**
 * An HTML fence shows as the page it describes once it has closed, in a
 * frame of its own. The code stays a toggle away.
 */
export function HtmlPreviewBlock({
	fence,
	text,
}: {
	fence: Fence;
	text: string;
}) {
	const { t } = useLingui();
	const incomplete = useIsCodeFenceIncomplete();
	const [view, setView] = useState<View>("preview");
	const [zoom, setZoom] = useState<PreviewZoom>("fit");

	const [fullScreen, setFullScreen] = useState(false);
	const showPreview = view === "preview" && !incomplete;
	const src = useMemo(
		() => (incomplete ? null : htmlPreviewUrl(previewDocument(text))),
		[incomplete, text],
	);
	const title = fence.file?.fileName ?? t({ message: "HTML preview" });
	const toggle = !incomplete && (
		<ViewToggle
			label={t({ message: "View" })}
			onChange={setView}
			options={[
				{ value: "code", label: t({ message: "Code" }) },
				{ value: "preview", label: t({ message: "Preview" }) },
			]}
			value={view}
		/>
	);
	return (
		<>
			<PlainCodeBlock
				fence={fence}
				text={text}
				actions={
					<>
						{toggle}
						{showPreview && (
							<>
								<ZoomMenu
									className={FENCE_BUTTON_CLASSNAME}
									onChange={setZoom}
									zoom={zoom}
								/>
								<FenceButton
									icon={Maximize2}
									label={t({ message: "Open full screen" })}
									onClick={() => setFullScreen(true)}
								/>
							</>
						)}
					</>
				}
				preview={
					showPreview &&
					src !== null && (
						<HtmlPreviewFrame src={src} title={title} zoom={zoom} />
					)
				}
			/>
			{fullScreen && src !== null && (
				<HtmlPreviewDialog
					initialZoom={zoom}
					onClose={() => setFullScreen(false)}
					src={src}
					title={title}
				/>
			)}
		</>
	);
}
