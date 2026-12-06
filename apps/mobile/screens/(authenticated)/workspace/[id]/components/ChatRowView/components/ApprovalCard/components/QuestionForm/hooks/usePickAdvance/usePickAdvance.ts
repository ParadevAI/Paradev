import { useCallback, useEffect, useState } from "react";

const PICK_HOLD_MS = 240;

export function usePickAdvance(
	goTo: (pageIndex: number) => void,
	holdMs = PICK_HOLD_MS,
) {
	const [target, setTarget] = useState<number | null>(null);

	useEffect(() => {
		if (target === null) return;
		const timer = setTimeout(() => {
			setTarget(null);
			goTo(target);
		}, holdMs);
		return () => clearTimeout(timer);
	}, [target, goTo, holdMs]);

	const cancel = useCallback(() => setTarget(null), []);
	return { advanceTo: setTarget, cancel };
}
