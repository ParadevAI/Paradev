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

export function usePickAdvance(goTo: (pageIndex: number) => void) {
	const goToRef = useRef(goTo);
	useEffect(() => {
		goToRef.current = goTo;
	});
	const [advance] = useState(() =>
		createPickAdvance((pageIndex) => goToRef.current(pageIndex), PICK_HOLD_MS),
	);
	useEffect(() => advance.cancel, [advance]);
	return advance;
}
