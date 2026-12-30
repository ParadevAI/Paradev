import { useContext, useEffect } from "react";
import { StyleSheet } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useDelayElapsed } from "../../../../hooks/useDelayElapsed";
import { LoadClockContext } from "../../../../hooks/useLoadClock";
import { useWaitStart } from "../../../../hooks/useWaitStart";
import { WaitNotice } from "../WaitNotice";

const SHOW_AFTER_MS = 500;
const SLOW_AFTER_MS = 45_000;
const FADE_IN = FadeIn.duration(500);

/** Nothing for the first half second, then a fade, so an open that ends just after it does not flash. */
export function DelayedWait({ label }: { label?: string }) {
	const { startedAt, drawn, markDrawn } = useWaitStart();
	const shown = useDelayElapsed(
		true,
		SHOW_AFTER_MS,
		useContext(LoadClockContext),
	);
	const slow = useDelayElapsed(true, SLOW_AFTER_MS, startedAt);
	useEffect(() => {
		if (shown) markDrawn();
	}, [shown, markDrawn]);
	if (!shown) return null;
	return (
		<Animated.View entering={drawn ? undefined : FADE_IN} style={styles.fill}>
			<WaitNotice label={label} slow={slow} />
		</Animated.View>
	);
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
