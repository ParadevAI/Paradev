import { type ReactNode, useRef } from "react";
import { LoadClockContext } from "../../hooks/useLoadClock";
import { type Wait, WaitContext } from "../../hooks/useWaitStart";

export function LoadClockProvider({
	openedAt,
	children,
}: {
	openedAt: number;
	children: ReactNode;
}) {
	const wait = useRef<Wait | null>(null);
	return (
		<LoadClockContext.Provider value={openedAt}>
			<WaitContext.Provider value={wait}>{children}</WaitContext.Provider>
		</LoadClockContext.Provider>
	);
}
