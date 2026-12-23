import {
	HtmlPreviewFrame,
	previewDocument,
} from "@superset/chat-ui/HtmlPreview";
import { htmlPreviewUrl } from "@superset/shared/html-preview";
import { useMemo } from "react";
import { getBaseName } from "renderer/lib/pathBasename";
import type { ViewProps } from "../../types";

export function HtmlPreviewView({ document, filePath }: ViewProps) {
	const html = document.content.kind === "text" ? document.content.value : null;
	const src = useMemo(
		() => (html === null ? null : htmlPreviewUrl(previewDocument(html))),
		[html],
	);

	if (src === null) {
		return null;
	}

	return (
		<HtmlPreviewFrame fill src={src} title={getBaseName(filePath)} zoom="fit" />
	);
}
