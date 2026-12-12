import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { MessageResponse } from "@/components/ai-elements/message";
import { logChatTiming } from "@/screens/(authenticated)/workspace/[id]/hooks/useChatTimingLog";

const SAMPLE =
	"**Ready.** Run `bun test` and read the [notes](https://example.com).";

/** One hidden message, drawn a frame after Home paints, so the markdown view's first-use setup is not paid by the first chat opened. */
export function MarkdownWarmup() {
	const [mounted, setMounted] = useState(false);
	const mountedAt = useRef(0);
	useEffect(() => {
		const frame = requestAnimationFrame(() => {
			mountedAt.current = Date.now();
			setMounted(true);
		});
		return () => cancelAnimationFrame(frame);
	}, []);
	if (!mounted) return null;
	return (
		<View
			accessibilityElementsHidden
			importantForAccessibility="no-hide-descendants"
			onLayout={() => {
				if (__DEV__)
					logChatTiming(
						`markdown warmup laid out in ${Date.now() - mountedAt.current}ms`,
						null,
					);
			}}
			pointerEvents="none"
			style={styles.hidden}
		>
			<MessageResponse>{SAMPLE}</MessageResponse>
		</View>
	);
}

const styles = StyleSheet.create({
	hidden: { position: "absolute", top: 0, left: 0, width: 320, opacity: 0 },
});
