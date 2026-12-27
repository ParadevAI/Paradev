import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { MessageResponse } from "@/components/ai-elements/message";
import { logChatTiming } from "@/screens/(authenticated)/workspace/[id]/hooks/useChatTimingLog";
import { DEV_PROBE_SAMPLES, WARMUP_SAMPLE } from "./samples";

const SAMPLES = __DEV__
	? [WARMUP_SAMPLE, ...DEV_PROBE_SAMPLES]
	: [WARMUP_SAMPLE];

/** One hidden message, drawn a frame after Home paints, so the markdown view's first-use setup is not paid by the first chat opened. */
export function MarkdownWarmup() {
	const [stage, setStage] = useState<number | null>(null);
	const startedAt = useRef(0);
	const committedAt = useRef(0);
	useEffect(() => {
		const frame = requestAnimationFrame(() => {
			startedAt.current = Date.now();
			setStage(0);
		});
		return () => cancelAnimationFrame(frame);
	}, []);
	useLayoutEffect(() => {
		if (stage !== null) committedAt.current = Date.now();
	}, [stage]);
	if (stage === null || stage >= SAMPLES.length) return null;
	const sample = SAMPLES[stage];
	return (
		<View
			key={sample.name}
			accessibilityElementsHidden
			importantForAccessibility="no-hide-descendants"
			onLayout={() => {
				if (!__DEV__) return;
				const now = Date.now();
				logChatTiming(
					`markdown ${sample.name} (${sample.markdown.length} chars) render+layout ${committedAt.current - startedAt.current}ms mount ${now - committedAt.current}ms`,
					null,
				);
				startedAt.current = Date.now();
				setStage(stage + 1);
			}}
			pointerEvents="none"
			style={styles.hidden}
		>
			<MessageResponse>{sample.markdown}</MessageResponse>
		</View>
	);
}

const styles = StyleSheet.create({
	hidden: { position: "absolute", top: 0, left: 0, width: 320, opacity: 0 },
});
