import { useEffect } from "react";
import { View } from "react-native";
import Animated, {
	cancelAnimation,
	useAnimatedStyle,
	useSharedValue,
	withRepeat,
	withTiming,
} from "react-native-reanimated";
import { Icon } from "@/components/ui/icon";
import { CloudIcon } from "@/screens/(authenticated)/components/CloudIcon";
import { useCloudGlyphLabel } from "./hooks/useCloudGlyphLabel";
import type { CloudGlyphState } from "./utils/cloudGlyphState";

const ASLEEP_DASH = "2.8 2.5";

/** The cloud mark after a cloud row's name: solid awake, dashed asleep, pulsing while it wakes. */
export function CloudStateGlyph({ state }: { state: CloudGlyphState }) {
	const label = useCloudGlyphLabel();
	const opacity = useSharedValue(1);
	const waking = state === "waking";
	const outline = state === "asleep" ? "dashed" : "solid";

	useEffect(() => {
		if (!waking) {
			cancelAnimation(opacity);
			opacity.value = 1;
			return;
		}
		opacity.value = withRepeat(withTiming(0.35, { duration: 700 }), -1, true);
		return () => cancelAnimation(opacity);
	}, [waking, opacity]);

	const pulse = useAnimatedStyle(() => ({ opacity: opacity.value }), [opacity]);

	return (
		<View
			accessible
			accessibilityLabel={label(state)}
			className={state === "asleep" ? "opacity-50" : undefined}
		>
			<Animated.View style={pulse}>
				{/* On iOS an svg view keeps its dashes when the prop goes away, so each outline needs its own view. */}
				<Icon
					key={outline}
					as={CloudIcon}
					className="text-muted-foreground size-3.5"
					strokeWidth={2}
					strokeDasharray={outline === "dashed" ? ASLEEP_DASH : undefined}
				/>
			</Animated.View>
		</View>
	);
}
