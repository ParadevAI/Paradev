import {
	FRAME_CHANNEL,
	type FrameMessage,
	HOST_CHANNEL,
} from "@superset/shared/page-comments-runtime";
import { forwardRef, useImperativeHandle, useRef } from "react";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { useOpenLink } from "@/hooks/useOpenLink";
import type { PageFrameHandle, PageFrameProps } from "./PageFrame.types";
import { frameNavigation, originOf } from "./utils/frameNavigation";

const BRIDGE = `(() => {
	if (window.__supersetCommentBridge) return;
	window.__supersetCommentBridge = true;
	window.addEventListener("message", (event) => {
		if (event.source !== window) return;
		const data = event.data;
		if (!data || data.channel !== ${JSON.stringify(FRAME_CHANNEL)}) return;
		window.ReactNativeWebView.postMessage(JSON.stringify(data));
	});
})();
true;`;

export const PageFrame = forwardRef<PageFrameHandle, PageFrameProps>(
	function PageFrame({ src, insetTop, onMessage, onLoadEnd, onError }, ref) {
		const webViewRef = useRef<WebView<object>>(null);
		const openLink = useOpenLink();

		useImperativeHandle(ref, () => ({
			send: (message) => {
				const payload = JSON.stringify({ channel: HOST_CHANNEL, ...message });
				const origin = originOf(src);
				if (!origin) return;
				webViewRef.current?.injectJavaScript(
					`window.postMessage(${payload}, ${JSON.stringify(origin)}); true;`,
				);
			},
			reload: () => webViewRef.current?.reload(),
		}));

		const handleMessage = (event: WebViewMessageEvent) => {
			if (originOf(event.nativeEvent.url) !== originOf(src)) return;
			let data: FrameMessage;
			try {
				data = JSON.parse(event.nativeEvent.data) as FrameMessage;
			} catch {
				return;
			}
			if (data.channel !== FRAME_CHANNEL) return;
			onMessage(data);
		};

		return (
			<WebView<object>
				ref={webViewRef}
				source={{ uri: src }}
				style={{ flex: 1, backgroundColor: "transparent" }}
				injectedJavaScript={BRIDGE}
				onMessage={handleMessage}
				onLoadEnd={onLoadEnd}
				onError={onError}
				onHttpError={onError}
				contentInset={{ top: insetTop, left: 0, right: 0, bottom: 0 }}
				contentInsetAdjustmentBehavior="never"
				automaticallyAdjustContentInsets={false}
				originWhitelist={["*"]}
				onShouldStartLoadWithRequest={(request) => {
					const decision = frameNavigation(request, src);
					if (decision === "open") openLink(request.url);
					return decision === "load";
				}}
				allowsInlineMediaPlayback
			/>
		);
	},
);
