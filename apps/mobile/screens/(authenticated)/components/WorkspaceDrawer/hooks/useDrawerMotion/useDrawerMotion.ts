import { useCallback, useEffect, useRef, useState } from "react";
import { Keyboard } from "react-native";
import { usePanGesture } from "react-native-gesture-handler";
import {
	type SharedValue,
	useSharedValue,
	withSpring,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { swipeToOpen } from "./swipeToOpen";
import { SWIPE_MIN_OFFSET, settleSwipe } from "./utils/settleSwipe";

const SWIPE_EDGE_WIDTH = 32;
const NEVER = 10_000;
const SPRING = {
	stiffness: 1000,
	damping: 500,
	mass: 3,
	overshootClamping: true,
} as const;

interface DrawerMotionOptions {
	open: boolean;
	setOpen: (open: boolean) => void;
	/** A screen that offers the drawer is in front. */
	available: boolean;
	width: number;
}

interface DrawerMotion {
	/** How far the screens have moved aside: 0 closed, `width` open. */
	offset: SharedValue<number>;
	gesture: ReturnType<typeof usePanGesture>;
	/** The panel is in view or moving. It unmounts when closed, so its polling stops. */
	revealed: boolean;
}

/** Follows `open` with a spring, and lets a sideways drag move the drawer. */
export function useDrawerMotion({
	open,
	setOpen,
	available,
	width,
}: DrawerMotionOptions): DrawerMotion {
	const [revealed, setRevealed] = useState(false);
	const offset = useSharedValue(0);
	const startOffset = useSharedValue(0);

	// A close that settled can report after the drawer was opened again.
	const openNow = useRef(open);
	const hide = useCallback(() => {
		if (!openNow.current) setRevealed(false);
	}, []);

	useEffect(() => {
		openNow.current = open;
		if (open) {
			Keyboard.dismiss();
			setRevealed(true);
		}
		offset.value = withSpring(open ? width : 0, SPRING, (finished) => {
			if (finished && !open) scheduleOnRN(hide);
		});
	}, [open, width, offset, hide]);

	const handleSwipeStart = useCallback(() => {
		Keyboard.dismiss();
		setRevealed(true);
	}, []);

	const gesture = usePanGesture({
		enabled: swipeToOpen && (available || open),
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
				width,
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
			offset.value = withSpring(
				nextOpen ? width : 0,
				{ ...SPRING, velocity: event.velocityX },
				(finished) => {
					if (finished && !nextOpen) scheduleOnRN(hide);
				},
			);
			if (nextOpen !== open) scheduleOnRN(setOpen, nextOpen);
		},
	});

	return { offset, gesture, revealed };
}
