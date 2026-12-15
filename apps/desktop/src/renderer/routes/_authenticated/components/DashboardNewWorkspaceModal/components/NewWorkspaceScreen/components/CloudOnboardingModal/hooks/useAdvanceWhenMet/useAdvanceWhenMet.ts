import { useEffect, useRef } from "react";

/**
 * Calls `onAdvance` once, `delayMs` after `met` turns from false to true.
 * A requirement that is already met at the first answer does not advance.
 */
export function useAdvanceWhenMet({
	met,
	delayMs,
	onAdvance,
}: {
	/** Undefined while the answer loads. */
	met: boolean | undefined;
	delayMs: number;
	onAdvance: () => void;
}) {
	const wasMissing = useRef(false);
	const advance = useRef(onAdvance);
	advance.current = onAdvance;

	useEffect(() => {
		if (met === false) wasMissing.current = true;
		if (!met || !wasMissing.current) return;
		wasMissing.current = false;
		const timer = setTimeout(() => advance.current(), delayMs);
		return () => clearTimeout(timer);
	}, [met, delayMs]);
}
