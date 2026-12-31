import { rawErrorMessage } from "@superset/i18n/errors";
import { toast } from "@superset/ui/sonner";
import { cloudTrpcClient } from "renderer/lib/cloud-trpc";
import type { SkippedMoveChat } from "renderer/routes/_authenticated/_dashboard/utils/groupMoveChats";
import { WorkspaceMoveToast } from "../../components/WorkspaceMoveToast";
import {
	useWorkspaceMoveProgressStore,
	type WorkspaceMoveProgressStage,
} from "../../stores/workspaceMoveProgressStore";
import { MOVE_CANCELLED } from "../describeMoveError";
import type { TerminalHandoff } from "../handOffTerminals";

const POLL_MS = 2_000;
/** Longer than a stuck move takes to fail on its own. */
const GIVE_UP_MS = 15 * 60 * 1000;
const MAX_MISSED_READS = 5;
const SUCCESS_LINGER_MS = 5_000;
/** Long enough to reach the toast's Open from wherever the person went. */
const OPEN_LINGER_MS = 12_000;

export interface WorkspaceMoveProgressHandle {
	/** Aborts when the person cancels the move from the toast. */
	signal: AbortSignal;
	setStage: (stage: "saving" | "creating") => void;
	/** Links the toast to the control plane's move, so a cancel elsewhere ends it. */
	begun: (workspaceMoveId: string) => void;
	/**
	 * Follows the move's chats into this workspace until the move ends. A
	 * person still looking at the old workspace then lands in the new one.
	 */
	follow: (
		toWorkspaceId: string,
		destination: {
			open: () => void;
			openOriginal: () => void;
			stayed: SkippedMoveChat[];
			/** The terminals' handoff, which can outlast the chats' move. */
			terminals?: Promise<TerminalHandoff>;
			/** Terminals are still moving, so the move is not done when the chats are. */
			terminalsPending?: boolean;
		},
	) => void;
	fail: (message: string, stopAndMove?: () => void) => void;
}

/** Shows a move's progress in a toast at the bottom until it ends. */
export function startWorkspaceMoveProgress(args: {
	name: string;
	destination: string;
	toCloud: boolean;
	sourceWorkspaceId: string;
	retry?: () => void;
}): WorkspaceMoveProgressHandle {
	const id = `workspace-move-${crypto.randomUUID()}`;
	const controller = new AbortController();
	const current = () => useWorkspaceMoveProgressStore.getState().moves[id];
	const update = useWorkspaceMoveProgressStore.getState().update;
	const dismiss = () => {
		toast.dismiss(id);
		useWorkspaceMoveProgressStore.getState().remove(id);
	};
	const { retry } = args;
	useWorkspaceMoveProgressStore.getState().start({
		id,
		workspaceMoveId: null,
		name: args.name,
		destination: args.destination,
		toCloud: args.toCloud,
		stayed: [],
		stayedTerminals: [],
		notRestartedTerminals: [],
		terminalsPending: false,
		open: null,
		stage: "saving",
		chats: null,
		error: null,
		failedDuring: null,
		retry: retry
			? () => {
					dismiss();
					retry();
				}
			: null,
		cancel: () => {
			controller.abort();
			update(id, { stage: "cancelled", cancel: null });
		},
	});
	toast.custom(() => <WorkspaceMoveToast moveId={id} />, {
		id,
		duration: Number.POSITIVE_INFINITY,
	});

	const stillViewingSource = () =>
		window.location.hash.includes(`/workspace/${args.sourceWorkspaceId}`);
	let terminalsSettled: Promise<void> = Promise.resolve();
	const finish = (
		stage: WorkspaceMoveProgressStage,
		destination: { open: () => void; openOriginal: () => void },
	) => {
		if (stage === "failed") return;
		const landed = stillViewingSource();
		if (landed) {
			destination.open();
			update(id, {
				open: null,
				openOriginal: () => {
					destination.openOriginal();
					dismiss();
				},
			});
		}
		if (stage === "ready") {
			void terminalsSettled.then(() => {
				const move = current();
				if (
					!move ||
					move.stayed.length ||
					move.stayedTerminals.length ||
					move.notRestartedTerminals.length
				)
					return;
				setTimeout(dismiss, landed ? SUCCESS_LINGER_MS : OPEN_LINGER_MS);
			});
		}
	};

	return {
		signal: controller.signal,
		setStage: (stage) => {
			if (current()?.stage === "cancelled") return;
			update(id, { stage });
		},
		begun: (workspaceMoveId) => update(id, { workspaceMoveId }),
		fail: (message, stopAndMove) => {
			const move = current();
			if (!move || move.stage === "cancelled") return;
			if (message === MOVE_CANCELLED) {
				update(id, { stage: "cancelled", cancel: null });
				return;
			}
			update(id, {
				stage: "failed",
				error: message,
				failedDuring: move.stage,
				stopAndMove: stopAndMove
					? () => {
							dismiss();
							stopAndMove();
						}
					: undefined,
				cancel: null,
			});
		},
		follow: (toWorkspaceId, destination) => {
			const open = () => {
				destination.open();
				dismiss();
			};
			update(id, {
				stage: "moving-chats",
				cancel: null,
				open,
				stayed: destination.stayed,
				terminalsPending: destination.terminalsPending ?? false,
			});
			if (destination.terminals) {
				terminalsSettled = destination.terminals.then(
					(handoff) =>
						update(id, {
							terminalsPending: false,
							stayedTerminals: handoff.stayed,
							notRestartedTerminals: handoff.notRestarted,
						}),
					() => update(id, { terminalsPending: false }),
				);
			}
			const startedAt = Date.now();
			let missed = 0;
			const poll = async () => {
				if (!current()) return;
				const latest = await cloudTrpcClient.workspaceMove.latest
					.query({ workspaceId: toWorkspaceId })
					.catch((error: unknown) => {
						console.warn(
							"[workspace-move] could not read the move's progress",
							rawErrorMessage(error),
						);
						return undefined;
					});
				if (
					latest &&
					latest.id === current()?.workspaceMoveId &&
					latest.toWorkspaceId === toWorkspaceId
				) {
					missed = 0;
					const ended = endedStage(latest.status);
					update(id, {
						chats: latest.chats,
						...(ended
							? {
									stage: ended,
									error: latest.error ?? null,
									failedDuring: "moving-chats",
								}
							: {}),
					});
					if (ended) {
						finish(ended, destination);
						return;
					}
				} else {
					missed += 1;
				}
				if (missed >= MAX_MISSED_READS || Date.now() - startedAt > GIVE_UP_MS) {
					if (current()) update(id, { stage: "unverified" });
					return;
				}
				setTimeout(() => void poll(), POLL_MS);
			};
			void poll();
		},
	};
}

function endedStage(status: string): WorkspaceMoveProgressStage | null {
	return status === "ready" || status === "partial" || status === "failed"
		? status
		: null;
}
