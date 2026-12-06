import { useEffect, useRef, useState } from "react";

const PICK_HOLD_MS = 240;

export function createPickAdvance(
	goTo: (pageIndex: number) => void,
	holdMs: number,
) {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const cancel = () => clearTimeout(timer);
	const advanceTo = (pageIndex: number) => {
		cancel();
		timer = setTimeout(() => goTo(pageIndex), holdMs);
	};
	return { advanceTo, cancel };
}

export function usePickAdvance(
	goTo: (pageIndex: number) => void,
	holdMs = PICK_HOLD_MS,
) {
	const goToRef = useRef(goTo);
	useEffect(() => {
		goToRef.current = goTo;
	});
	const [advance] = useState(() =>
		createPickAdvance((pageIndex) => goToRef.current(pageIndex), holdMs),
	);
	useEffect(() => advance.cancel, [advance]);
	return advance;
}
