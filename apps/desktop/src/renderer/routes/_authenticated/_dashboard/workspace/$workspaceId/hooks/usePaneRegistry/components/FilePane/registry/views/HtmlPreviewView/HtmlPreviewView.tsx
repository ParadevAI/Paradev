import { Trans } from "@lingui/react/macro";
import { HtmlPreviewFrame } from "@superset/chat-ui/HtmlPreview";
import {
	HTML_PREVIEW_MAX_BYTES,
	htmlPreviewUrl,
} from "@superset/shared/html-preview";
import { useMemo } from "react";
import { getBaseName } from "renderer/lib/pathBasename";
import type { ViewProps } from "../../types";

export function HtmlPreviewView({
	document,
	filePath,
	onFramePointerDown,
}: ViewProps) {
	const html = document.content.kind === "text" ? document.content.value : null;
	const src = useMemo(() => {
		if (html === null || html.length > HTML_PREVIEW_MAX_BYTES) return null;
		if (new TextEncoder().encode(html).byteLength > HTML_PREVIEW_MAX_BYTES)
			return null;
		return htmlPreviewUrl(html, "file");
	}, [html]);

	if (html === null) return null;
	if (!src) {
		return (
			<div className="flex h-full items-center justify-center p-4 text-sm text-muted-foreground">
				<Trans>This preview is too large to show.</Trans>
			</div>
		);
	}

	return (
		<HtmlPreviewFrame
			key={src}
			fill
			src={src}
			title={getBaseName(filePath)}
			zoom={1}
			onFramePointerDown={onFramePointerDown}
		/>
	);
}
