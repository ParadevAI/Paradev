const UNIT_MS = { m: 60_000, h: 3_600_000, d: 86_400_000 } as const;

/** `30m`, `12h`, `7d` before now, or an ISO time; null for anything else. */
export function sinceTime(given: string, now: Date): Date | null {
	const ago = /^(\d{1,6})([mhd])$/.exec(given);
	if (ago?.[1])
		return new Date(
			Math.max(
				0,
				now.getTime() -
					Number(ago[1]) * UNIT_MS[ago[2] as keyof typeof UNIT_MS],
			),
		);
	if (!/^\d{4}-\d{2}-\d{2}/.test(given)) return null;
	const at = new Date(given);
	return Number.isNaN(at.getTime()) ? null : at;
}
