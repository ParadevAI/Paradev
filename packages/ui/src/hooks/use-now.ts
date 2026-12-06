"use client";

import { useEffect, useState } from "react";

export function useNow(intervalMs: number, fixed?: Date): Date {
	const [now, setNow] = useState(() => new Date());
	useEffect(() => {
		if (fixed) return;
		setNow(new Date());
		const id = setInterval(() => setNow(new Date()), intervalMs);
		return () => clearInterval(id);
	}, [intervalMs, fixed]);
	return fixed ?? now;
}
