export interface WorkspaceActionInput {
	status: string;
	version: number;
	region: string;
	environmentArchived: boolean;
	box: { status: string; persistent: boolean; asleepMs: number } | null;
}

/** The first rule that holds decides; a workspace no rule stops is moved. */
export function decideWorkspaceAction(input: WorkspaceActionInput) {
	const { box } = input;
	const rules: [boolean, "SKIP" | "REFUSE", string][] = [
		[input.version >= 2, "SKIP", "already on a drive"],
		[input.status !== "asleep", "REFUSE", `${input.status}, not asleep`],
		[
			input.region !== "sfo1",
			"REFUSE",
			`${input.region}: drives are sfo1 only`,
		],
		[input.environmentArchived, "REFUSE", "the environment is archived"],
		[!box, "REFUSE", "the saved box is gone"],
		[!box?.persistent, "REFUSE", "the box is not a saved box"],
		[box?.status !== "stopped", "REFUSE", `the saved box is ${box?.status}`],
		[(box?.asleepMs ?? 0) < 3_600_000, "SKIP", "asleep for less than an hour"],
	];
	const [, kind, reason] = rules.find(([holds]) => holds) ?? [
		true,
		"MOVE",
		"asleep saved box",
	];
	return { kind, reason };
}
