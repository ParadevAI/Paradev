import { useEffect, useState } from "react";

export function useDelayElapsed(active: boolean, delayMs: number): boolean {
	const [elapsed, setElapsed] = useState(false);
	useEffect(() => {
		if (!active) {
			setElapsed(false);
			return;
		}
		const timer = setTimeout(() => setElapsed(true), delayMs);
		return () => clearTimeout(timer);
	}, [active, delayMs]);
	return elapsed;
}
