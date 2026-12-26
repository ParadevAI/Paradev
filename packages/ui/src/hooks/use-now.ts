"use client";

import { useEffect, useState } from "react";

/** The current time, updated every `intervalMs` while live: not `fixed` and not `paused`. */
export function useNow(intervalMs: number, fixed?: Date, paused = false): Date {
	const live = !fixed && !paused;
	const [now, setNow] = useState(() => new Date());
	const [wasLive, setWasLive] = useState(live);
	if (live !== wasLive) {
		setWasLive(live);
		if (live) setNow(() => new Date());
	}
	useEffect(() => {
		if (!live) return;
		setNow(new Date());
		const id = setInterval(() => setNow(new Date()), intervalMs);
		return () => clearInterval(id);
	}, [intervalMs, live]);
	return fixed ?? now;
}
