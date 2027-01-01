import { useEffect, useEffectEvent, useRef } from "react";

/** Calls `onReconnect` each time the chat's stream opens again after a drop. */
export function useOnReconnect(
	open: boolean,
	onReconnect: (() => void) | undefined,
): void {
	const opened = useRef(false);
	const reconnected = useEffectEvent(() => onReconnect?.());
	useEffect(() => {
		if (!open) return;
		if (opened.current) reconnected();
		opened.current = true;
	}, [open]);
}
