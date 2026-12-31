const trackers = new Map<string, AbortController>();

type Progress = {
	id: string;
	status: string;
	fromWorkspaceId: string;
	createdAt: Date;
};

export function trackWorkspaceMove<T extends Progress>({
	workspaceId,
	moveId,
	latest,
	onEnd,
	stillActive,
	pollMs = 5000,
	timeoutMs = 15 * 60_000,
}: {
	workspaceId: string;
	moveId: string;
	latest: (signal: AbortSignal) => Promise<T | null>;
	onEnd: (move: T | null) => void;
	stillActive: () => boolean;
	pollMs?: number;
	timeoutMs?: number;
}) {
	trackers.get(workspaceId)?.abort();
	const controller = new AbortController();
	const { signal } = controller;
	trackers.set(workspaceId, controller);
	const started = Date.now();
	const finish = (move: T | null) => {
		if (signal.aborted) return;
		controller.abort();
		if (stillActive()) onEnd(move);
	};
	const poll = async () => {
		if (!stillActive()) {
			controller.abort();
			return;
		}
		const move = await latest(signal).catch(() => null);
		if (signal.aborted) return;
		if (
			move?.id === moveId &&
			move.status !== "moving" &&
			move.status !== "pending"
		) {
			finish(move);
			return;
		}
		if (
			move &&
			move.id !== moveId &&
			move.fromWorkspaceId === workspaceId &&
			move.createdAt.getTime() > started
		) {
			finish(null);
			return;
		}
		timer = setTimeout(poll, pollMs);
	};
	let timer = setTimeout(poll, pollMs);
	const deadline = setTimeout(() => finish(null), timeoutMs);
	signal.addEventListener(
		"abort",
		() => {
			clearTimeout(timer);
			clearTimeout(deadline);
			trackers.delete(workspaceId);
		},
		{ once: true },
	);
}
