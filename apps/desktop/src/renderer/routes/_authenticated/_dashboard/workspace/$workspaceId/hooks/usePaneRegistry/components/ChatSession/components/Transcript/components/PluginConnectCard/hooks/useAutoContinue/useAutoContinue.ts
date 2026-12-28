import { useEffect, useRef } from "react";

/**
 * Continues the chat one time after a sign-in that started here, unless the user has sent
 * something else since: then only the Continue button does.
 */
export function useAutoContinue({
	startedHere,
	latest,
	canContinue,
	onContinue,
}: {
	startedHere: boolean;
	latest: boolean;
	canContinue: boolean;
	onContinue: () => void;
}): void {
	const done = useRef(false);
	useEffect(() => {
		if (!startedHere || !latest || !canContinue || done.current) return;
		done.current = true;
		onContinue();
	}, [startedHere, latest, canContinue, onContinue]);
}
