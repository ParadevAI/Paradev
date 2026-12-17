/** What a step checks before it starts and after each tool round. */
export interface StepCheck {
	superseded: boolean;
	spent: number;
}

/**
 * A step's two checks, whether its work was replaced and what its payer
 * spent today, from one read: the step asks both at once, and the read
 * answers both.
 */
export function stepChecks(read: () => Promise<StepCheck>) {
	let pending: Promise<StepCheck> | null = null;
	const current = () => {
		pending ??= read().finally(() => {
			pending = null;
		});
		return pending;
	};
	return {
		isSuperseded: async () => (await current()).superseded,
		spentToday: async () => (await current()).spent,
	};
}
