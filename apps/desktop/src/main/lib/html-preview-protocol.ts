import { msg } from "@lingui/core/macro";
import { i18n } from "@superset/i18n";
import {
	HTML_PREVIEW_CSP,
	HTML_PREVIEW_POINTER_DOWN,
	HTML_PREVIEW_SCHEME,
	readHtmlPreviewUrl,
} from "@superset/shared/html-preview";

const DOCUMENT_HEADERS = {
	"Content-Type": "text/html; charset=utf-8",
	"Content-Security-Policy": HTML_PREVIEW_CSP,
	"X-Content-Type-Options": "nosniff",
	"Referrer-Policy": "no-referrer",
	"Cache-Control": "no-store",
};

// Establish the private channel before any file script or meta CSP takes effect.
const FILE_POINTER_SCRIPT = `<script>(()=>{
	const {port1,port2}=new MessageChannel();
	const send=port1.postMessage.bind(port1);
	parent.postMessage("${HTML_PREVIEW_POINTER_DOWN}","*",[port2]);
	window.addEventListener("pointerdown",e=>{if(e.isTrusted)send("pointerdown")},true);
	window.addEventListener("pagehide",e=>{if(e.isTrusted)send("pagehide")},true);
	document.currentScript.remove();
})()</script>`;

function withFilePointerListener(html: string): string {
	// Stay after the doctype to preserve standards mode. Only scan the prologue.
	const opening =
		/[\t\n\f\r ]*(?:<!--(?:-?>|[\s\S]*?--!?>)|<(?:\?|!(?!--))[^>]*>|<(?:html|head)(?=[\s>])(?:[^>"']|"[^"]*"|'[^']*')*>)/iy;
	let offset = 0;
	while (opening.test(html)) offset = opening.lastIndex;
	return html.slice(0, offset) + FILE_POINTER_SCRIPT + html.slice(offset);
}

/** Serve previews from their own origin so they do not inherit the renderer's policy. */
export function htmlPreviewProtocolHandler(request: Request): Response {
	const read = readHtmlPreviewUrl(request.url);
	if (read.status === "ok") {
		const body = read.isFile
			? withFilePointerListener(new TextDecoder().decode(read.document))
			: read.document;
		return new Response(body, {
			status: 200,
			headers: DOCUMENT_HEADERS,
		});
	}
	if (read.status === "too-large") {
		return new Response(
			i18n._(msg({ message: "This preview is too large to show." })),
			{
				status: 413,
				headers: {
					...DOCUMENT_HEADERS,
					"Content-Type": "text/plain; charset=utf-8",
				},
			},
		);
	}
	return new Response("Not found", { status: 404 });
}

const isHtmlPreviewUrl = (url: string) =>
	url.startsWith(`${HTML_PREVIEW_SCHEME}:`);

/**
 * A preview page may move only to another preview document. Its policy stops
 * every fetch, but not a navigation of its own frame, which would load a remote
 * page inside the chat with the preview's data in the URL.
 */
export function leavesHtmlPreview(
	frameUrl: string,
	targetUrl: string,
): boolean {
	return isHtmlPreviewUrl(frameUrl) && !isHtmlPreviewUrl(targetUrl);
}
