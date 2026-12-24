import { useEffect, useRef } from "react";

/** Continues the chat one time, as soon as it is wanted and nothing blocks it. */
export function useAutoContinue({
	wanted,
	canContinue,
	onContinue,
}: {
	wanted: boolean;
	canContinue: boolean;
	onContinue: () => void;
}): void {
	const done = useRef(false);
	useEffect(() => {
		if (!wanted || !canContinue || done.current) return;
		done.current = true;
		onContinue();
	}, [wanted, canContinue, onContinue]);
}
