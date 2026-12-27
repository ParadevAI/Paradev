export type SetupStep = readonly [
	label: string,
	run: () => void | Promise<void>,
];

type LogFailure = (message: string, error: unknown) => void;

export function runStepsOnce(
	steps: readonly SetupStep[],
	logFailure: LogFailure = console.error,
): () => void {
	let started = false;

	const runStep = async ([label, run]: SetupStep) => {
		try {
			await run();
		} catch (error) {
			logFailure(`[post-onboarding-setup] ${label} failed:`, error);
		}
	};

	return () => {
		if (started) return;
		started = true;
		for (const step of steps) void runStep(step);
	};
}
