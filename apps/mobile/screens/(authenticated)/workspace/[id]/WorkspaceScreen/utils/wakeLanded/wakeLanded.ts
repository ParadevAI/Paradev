interface WakeState {
	waking: boolean;
	unreachable: boolean;
}

export function wakeLanded(before: WakeState, after: WakeState): boolean {
	return (
		(before.waking || before.unreachable) && !after.waking && !after.unreachable
	);
}
