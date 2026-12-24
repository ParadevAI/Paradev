import { Trans } from "@lingui/react/macro";
import { HtmlPreviewFrame } from "@superset/chat-ui/HtmlPreview";
import {
	HTML_PREVIEW_MAX_BYTES,
	htmlPreviewUrl,
} from "@superset/shared/html-preview";
import { useEffect, useMemo, useRef } from "react";
import { getBaseName } from "renderer/lib/pathBasename";
import { FRAME_PRESS_CHANNEL, type FramePress } from "shared/frame-press";
import type { ViewProps } from "../../types";

export function HtmlPreviewView({
	document,
	filePath,
	onFramePointerDown,
}: ViewProps) {
	const container = useRef<HTMLDivElement>(null);
	const html = document.content.kind === "text" ? document.content.value : null;
	const src = useMemo(() => {
		if (html === null || html.length > HTML_PREVIEW_MAX_BYTES) return null;
		if (new TextEncoder().encode(html).byteLength > HTML_PREVIEW_MAX_BYTES)
			return null;
		return htmlPreviewUrl(html);
	}, [html]);

	useEffect(() => {
		const element = container.current;
		if (!src || !element || !onFramePointerDown) return;
		const onPress = ({ x, y }: FramePress) => {
			const target = element.ownerDocument.elementFromPoint(x, y);
			if (target instanceof HTMLIFrameElement && element.contains(target))
				onFramePointerDown();
		};
		window.ipcRenderer.on(FRAME_PRESS_CHANNEL, onPress);
		return () => window.ipcRenderer.off(FRAME_PRESS_CHANNEL, onPress);
	}, [onFramePointerDown, src]);

	if (html === null) return null;
	if (!src) {
		return (
			<div className="flex h-full items-center justify-center p-4 text-sm text-muted-foreground">
				<Trans>This preview is too large to show.</Trans>
			</div>
		);
	}

	return (
		<div className="h-full w-full" ref={container}>
			<HtmlPreviewFrame
				key={filePath}
				fill
				src={src}
				title={getBaseName(filePath)}
				zoom={1}
			/>
		</div>
	);
}
