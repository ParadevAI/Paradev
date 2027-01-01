import { useCallback, useEffect, useRef, useState } from "react";
import type { LayoutChangeEvent } from "react-native";

export const OLDER_PAGES_KEEP_POSITION = { data: true, size: true };

/** The screen, and the half of one above it where the list reports its start as reached. */
const FILLED_VIEWPORTS = 1.5;

type LoadOlder = () => Promise<boolean>;

/**
 * A page per reach of the top, stopped by a failure until retried, as desktop's
 * Transcript/hooks/useLoadOlderOnReach/useLoadOlderOnReach.ts:8. A chat too
 * short to scroll loads on by itself: the list does not report its start again
 * while it follows its end. A new `onLoadOlder` is another source: it does not
 * wait for the page of the one before, or show its failure.
 */
export function useLoadOlderOnStart({
	hasOlder,
	onLoadOlder,
}: {
	hasOlder: boolean;
	onLoadOlder: LoadOlder;
}) {
	const [last, setLast] = useState<{
		from: LoadOlder;
		state: "loading" | "failed";
	} | null>(null);
	const running = useRef<LoadOlder | null>(null);
	if (last?.state === "failed" && (!hasOlder || last.from !== onLoadOlder))
		setLast(null);
	const state = last?.from === onLoadOlder ? last.state : null;
	const failed = state === "failed";

	const load = useCallback(() => {
		if (running.current === onLoadOlder) return;
		running.current = onLoadOlder;
		setLast({ from: onLoadOlder, state: "loading" });
		void onLoadOlder()
			.catch(() => false)
			.then((loaded) => {
				if (running.current !== onLoadOlder) return;
				running.current = null;
				setLast(loaded ? null : { from: onLoadOlder, state: "failed" });
			});
	}, [onLoadOlder]);

	const onStartReached = useCallback(() => {
		if (hasOlder && !failed) load();
	}, [hasOlder, failed, load]);

	const viewportHeight = useRef(0);
	const contentHeight = useRef(0);
	const fill = useCallback(() => {
		if (viewportHeight.current === 0 || contentHeight.current === 0) return;
		if (contentHeight.current < viewportHeight.current * FILLED_VIEWPORTS)
			onStartReached();
	}, [onStartReached]);
	useEffect(fill, [fill]);
	const onLayout = useCallback(
		(event: LayoutChangeEvent) => {
			viewportHeight.current = event.nativeEvent.layout.height;
			fill();
		},
		[fill],
	);
	const onContentSizeChange = useCallback(
		(_width: number, height: number) => {
			contentHeight.current = height;
			fill();
		},
		[fill],
	);

	const loading = state === "loading";
	return {
		listProps: {
			onStartReached,
			onLayout,
			onContentSizeChange,
			loadingOlder: loading,
		},
		loading,
		failed,
		retry: load,
	};
}
