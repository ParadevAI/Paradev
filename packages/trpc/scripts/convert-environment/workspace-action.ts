export interface WorkspaceActionInput {
	status: string;
	version: number;
	region: string;
	environmentArchived: boolean;
	box: {
		status: string;
		persistent: boolean;
		asleepMs: number;
		/** When its last snapshot expired, if it has: nothing can resume the box. */
		snapshotExpired?: string;
	} | null;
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
		[
			!!box?.snapshotExpired,
			"REFUSE",
			`the saved box's snapshot expired ${box?.snapshotExpired}: the workspace cannot wake`,
		],
		[(box?.asleepMs ?? 0) < 3_600_000, "SKIP", "asleep for less than an hour"],
	];
	const [, kind, reason] = rules.find(([holds]) => holds) ?? [
		true,
		"MOVE",
		"asleep saved box",
	];
	return { kind, reason };
}

export interface SeenBox {
	snapshot: string | undefined;
	updatedAt: number;
}

/** Why the saved box is no longer the one seen before, or null: a wake may resume it at any time. */
export function changedSince(
	seen: SeenBox,
	box: { status: string; currentSnapshotId?: string; updatedAt: Date } | null,
): string | null {
	if (!box) return "the saved box is gone";
	if (box.status !== "stopped") return `the saved box is ${box.status}`;
	if (box.currentSnapshotId !== seen.snapshot)
		return "the saved box has a new snapshot";
	if (box.updatedAt.getTime() !== seen.updatedAt)
		return "the saved box was updated";
	return null;
}
