import { useEffect, useState } from "react";

export function useCountdown(fromSeconds: number): number {
	const [secondsLeft, setSecondsLeft] = useState(fromSeconds);
	useEffect(() => {
		setSecondsLeft(fromSeconds);
	}, [fromSeconds]);
	useEffect(() => {
		if (secondsLeft <= 0) return;
		const tick = setTimeout(() => setSecondsLeft(secondsLeft - 1), 1000);
		return () => clearTimeout(tick);
	}, [secondsLeft]);
	return secondsLeft;
}
