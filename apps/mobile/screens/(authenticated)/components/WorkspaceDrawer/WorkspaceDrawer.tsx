import { useLingui } from "@lingui/react/macro";
import {
	type ReactNode,
	useCallback,
	useEffect,
	useMemo,
	useState,
} from "react";
import {
	Keyboard,
	Pressable,
	StyleSheet,
	useWindowDimensions,
	View,
} from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, {
	interpolate,
	useAnimatedProps,
	useAnimatedStyle,
	useSharedValue,
	withSpring,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { useTheme } from "@/hooks/useTheme";
import { useWorkspaceDrawerStore } from "@/screens/(authenticated)/stores/workspaceDrawerStore";
import { DrawerPanel } from "./components/DrawerPanel";
import { useCloseOnBack } from "./hooks/useCloseOnBack";
import { DrawerRoutesContext } from "./hooks/useWorkspaceDrawerOffered";
import { swipeToOpen } from "./swipeToOpen";
import { settleSwipe } from "./utils/settleSwipe";

const WIDTH_RATIO = 0.82;
const MAX_WIDTH = 340;
const CONTENT_RADIUS = 36;
const SCRIM_OPACITY = 0.4;
const PANEL_PARALLAX = 16;
const SWIPE_MIN_OFFSET = 5;
const SWIPE_EDGE_WIDTH = 32;
const NEVER = 10_000;
const SPRING = {
	stiffness: 1000,
	damping: 500,
	mass: 3,
	overshootClamping: true,
} as const;

interface WorkspaceDrawerProps {
	/** Keys of the workspace routes that offer the drawer. */
	routeKeys: readonly string[];
	focusedRoute: { key: string; params?: object } | undefined;
	children: ReactNode;
}

/**
 * Slides the screens aside to show the workspace list under them. The tree
 * under `children` keeps its shape whether or not the drawer is offered, so
 * turning it on does not remount the screens.
 */
export function WorkspaceDrawer({
	routeKeys,
	focusedRoute,
	children,
}: WorkspaceDrawerProps) {
	const { t } = useLingui();
	const theme = useTheme();
	const { width } = useWindowDimensions();
	const drawerWidth = Math.min(Math.round(width * WIDTH_RATIO), MAX_WIDTH);
	const signature = routeKeys.join("\n");
	const offeredRoutes = useMemo(
		() => new Set(signature ? signature.split("\n") : []),
		[signature],
	);
	const focusedId = (focusedRoute?.params as { id?: unknown } | undefined)?.id;
	const workspaceId =
		focusedRoute &&
		offeredRoutes.has(focusedRoute.key) &&
		typeof focusedId === "string"
			? focusedId
			: null;
	const enabled = workspaceId !== null;
	const open = useWorkspaceDrawerStore((state) => state.open);
	const setOpen = useWorkspaceDrawerStore((state) => state.setOpen);
	const [revealed, setRevealed] = useState(false);
	const offset = useSharedValue(0);
	const startOffset = useSharedValue(0);

	useEffect(() => {
		if (!enabled) setOpen(false);
	}, [enabled, setOpen]);

	const handleSettledClosed = useCallback(() => {
		if (!enabled) setRevealed(false);
	}, [enabled]);

	useEffect(() => {
		if (open) {
			Keyboard.dismiss();
			setRevealed(true);
		}
		offset.value = withSpring(open ? drawerWidth : 0, SPRING, (finished) => {
			if (finished && !open) scheduleOnRN(handleSettledClosed);
		});
	}, [open, drawerWidth, offset, handleSettledClosed]);

	const close = useCallback(() => setOpen(false), [setOpen]);
	useCloseOnBack(open, close);

	const handleSwipeStart = useCallback(() => {
		Keyboard.dismiss();
		setRevealed(true);
	}, []);

	const pan = usePanGesture({
		enabled: swipeToOpen && (enabled || open),
		hitSlop: open ? undefined : { left: 0, width: SWIPE_EDGE_WIDTH },
		activeOffsetX: [open ? -SWIPE_MIN_OFFSET : -NEVER, SWIPE_MIN_OFFSET],
		failOffsetX: [open ? -NEVER : -SWIPE_MIN_OFFSET, NEVER],
		failOffsetY: [-SWIPE_MIN_OFFSET, SWIPE_MIN_OFFSET],
		onBegin: () => {
			"worklet";
			startOffset.value = offset.value;
		},
		onActivate: () => {
			"worklet";
			scheduleOnRN(handleSwipeStart);
		},
		onUpdate: (event) => {
			"worklet";
			offset.value = Math.min(
				Math.max(startOffset.value + event.translationX, 0),
				drawerWidth,
			);
		},
		onDeactivate: (event) => {
			"worklet";
			const nextOpen = settleSwipe({
				open,
				translationX: event.translationX,
				velocityX: event.velocityX,
				canceled: event.canceled,
			});
			offset.value = withSpring(nextOpen ? drawerWidth : 0, {
				...SPRING,
				velocity: event.velocityX,
			});
			if (nextOpen !== open) scheduleOnRN(setOpen, nextOpen);
		},
	});

	const contentStyle = useAnimatedStyle(() => ({
		transform: [{ translateX: offset.value }],
		borderRadius: interpolate(
			offset.value,
			[0, drawerWidth],
			[0, CONTENT_RADIUS],
		),
	}));
	const panelStyle = useAnimatedStyle(() => ({
		opacity: interpolate(offset.value, [0, drawerWidth], [0.3, 1]),
		transform: [
			{
				translateX: interpolate(
					offset.value,
					[0, drawerWidth],
					[-PANEL_PARALLAX, 0],
				),
			},
		],
	}));
	const scrimStyle = useAnimatedStyle(() => ({
		opacity: interpolate(offset.value, [0, drawerWidth], [0, 1]),
		borderRadius: interpolate(
			offset.value,
			[0, drawerWidth],
			[0, CONTENT_RADIUS],
		),
	}));
	const scrimProps = useAnimatedProps(() => ({
		pointerEvents: offset.value > 1 ? ("auto" as const) : ("none" as const),
	}));

	return (
		<GestureDetector gesture={pan}>
			<View className="bg-background flex-1" collapsable={false}>
				{revealed ? (
					<Animated.View
						accessibilityElementsHidden={!open}
						importantForAccessibility={open ? "auto" : "no-hide-descendants"}
						style={[styles.panel, { width: drawerWidth }, panelStyle]}
					>
						<DrawerPanel activeWorkspaceId={workspaceId} />
					</Animated.View>
				) : null}
				<Animated.View style={[styles.content, contentStyle]}>
					<View
						accessibilityElementsHidden={open}
						importantForAccessibility={open ? "no-hide-descendants" : "auto"}
						className="flex-1"
					>
						<DrawerRoutesContext.Provider value={offeredRoutes}>
							{children}
						</DrawerRoutesContext.Provider>
					</View>
					<Animated.View
						accessibilityElementsHidden={!open}
						importantForAccessibility={open ? "auto" : "no-hide-descendants"}
						animatedProps={scrimProps}
						style={[
							StyleSheet.absoluteFill,
							styles.scrim,
							{ borderColor: theme.border },
							scrimStyle,
						]}
					>
						<Pressable
							accessibilityRole="button"
							accessibilityLabel={t({ message: "Close" })}
							onPress={close}
							style={StyleSheet.absoluteFill}
						/>
					</Animated.View>
				</Animated.View>
			</View>
		</GestureDetector>
	);
}

const styles = StyleSheet.create({
	panel: {
		position: "absolute",
		top: 0,
		bottom: 0,
		left: 0,
	},
	content: {
		flex: 1,
		overflow: "hidden",
		borderCurve: "continuous",
	},
	scrim: {
		backgroundColor: `rgba(0, 0, 0, ${SCRIM_OPACITY})`,
		borderWidth: StyleSheet.hairlineWidth,
		borderCurve: "continuous",
	},
});
