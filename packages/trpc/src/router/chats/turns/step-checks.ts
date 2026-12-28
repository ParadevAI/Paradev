/** What a step checks before it starts and after each tool round. */
export interface StepCheck {
	superseded: boolean;
	spent: number;
}

/**
 * A step's two checks, whether its work was replaced and what its payer
 * spent today, from one read: the step asks both at once, and the read
 * answers both. `readAhead` starts the read the next pair of checks takes,
 * so it runs beside the step's other reads.
 */
export function stepChecks(read: () => Promise<StepCheck>) {
	let ahead: Promise<StepCheck> | null = null;
	let pending: Promise<StepCheck> | null = null;
	const current = () => {
		if (!pending) {
			const taken = ahead ?? read();
			ahead = null;
			pending = taken;
			taken
				.finally(() => {
					if (pending === taken) pending = null;
				})
				.catch(() => {});
		}
		return pending;
	};
	return {
		readAhead() {
			ahead ??= read();
			ahead.catch(() => {});
		},
		isSuperseded: async () => (await current()).superseded,
		spentToday: async () => (await current()).spent,
	};
}
