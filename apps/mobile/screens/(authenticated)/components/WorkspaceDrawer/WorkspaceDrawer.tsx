import { useLingui } from "@lingui/react/macro";
import { type ReactNode, useCallback, useEffect, useMemo } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import Animated, {
	interpolate,
	useAnimatedProps,
	useAnimatedStyle,
} from "react-native-reanimated";
import { useTheme } from "@/hooks/useTheme";
import { useWorkspaceDrawerStore } from "@/screens/(authenticated)/stores/workspaceDrawerStore";
import { DrawerPanel } from "./components/DrawerPanel";
import { useCloseOnBack } from "./hooks/useCloseOnBack";
import { useDrawerMotion } from "./hooks/useDrawerMotion";
import { DrawerRoutesContext } from "./hooks/useWorkspaceDrawerOffered";

const WIDTH_RATIO = 0.82;
const MAX_WIDTH = 340;
const CONTENT_RADIUS = 36;
const SCRIM_OPACITY = 0.4;
const PANEL_PARALLAX = 16;

interface WorkspaceDrawerProps {
	/** Keys of the workspace routes that offer the drawer. */
	routeKeys: readonly string[];
	/** The workspace in front, when its route offers the drawer. */
	activeWorkspaceId: string | null;
	children: ReactNode;
}

/**
 * Slides the screens aside to show the workspace list under them. The tree
 * under `children` keeps its shape whether or not the drawer is offered, so
 * turning it on does not remount the screens.
 */
export function WorkspaceDrawer({
	routeKeys,
	activeWorkspaceId,
	children,
}: WorkspaceDrawerProps) {
	const { t } = useLingui();
	const theme = useTheme();
	const { width } = useWindowDimensions();
	const drawerWidth = Math.min(Math.round(width * WIDTH_RATIO), MAX_WIDTH);
	// The layout builds a new array on every render.
	const signature = routeKeys.join("\n");
	const offeredRoutes = useMemo(
		() => new Set(signature ? signature.split("\n") : []),
		[signature],
	);
	const available = activeWorkspaceId !== null;
	const open = useWorkspaceDrawerStore((state) => state.open);
	const setOpen = useWorkspaceDrawerStore((state) => state.setOpen);

	useEffect(() => {
		if (!available) setOpen(false);
	}, [available, setOpen]);

	const close = useCallback(() => setOpen(false), [setOpen]);
	useCloseOnBack(open, close);

	const { offset, gesture, revealed } = useDrawerMotion({
		open,
		setOpen,
		available,
		width: drawerWidth,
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
		<GestureDetector gesture={gesture}>
			<View className="bg-background flex-1" collapsable={false}>
				{revealed ? (
					<Animated.View
						accessibilityElementsHidden={!open}
						importantForAccessibility={open ? "auto" : "no-hide-descendants"}
						style={[styles.panel, { width: drawerWidth }, panelStyle]}
					>
						<DrawerPanel activeWorkspaceId={activeWorkspaceId} />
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
