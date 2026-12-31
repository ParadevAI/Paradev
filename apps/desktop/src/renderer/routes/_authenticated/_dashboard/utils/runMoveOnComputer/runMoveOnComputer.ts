import { rawErrorMessage } from "@superset/i18n/errors";
import { cloudTrpcClient } from "renderer/lib/cloud-trpc";
import type { HostServiceClient } from "renderer/lib/host-service-client";

/**
 * Carries out a move to a computer, which the control plane recorded but
 * cannot reach: the chat's history and session files go into that
 * computer's host, the control plane switches the chat there, then its agent
 * starts. Any failure is reported, so the move shows as failed and the chat
 * stays where it was. A move another run already claimed is left to it,
 * here or in another window.
 */
/** `held` when another run holds the copy, here or in another window; it may be taken over once that run goes quiet. */
export type MoveRunOutcome = "done" | "held";

export function runMoveOnComputer(args: {
	moveId: string;
	host: HostServiceClient;
}): Promise<MoveRunOutcome> {
	const running = runningMoves.get(args.moveId);
	if (running) return running;
	const run = carryOut(args).finally(() => runningMoves.delete(args.moveId));
	runningMoves.set(args.moveId, run);
	return run;
}

/** The pane, the workspace move and the boot pickup may all start the same move. */
const runningMoves = new Map<string, Promise<MoveRunOutcome>>();

async function carryOut({
	moveId,
	host,
}: {
	moveId: string;
	host: HostServiceClient;
}): Promise<MoveRunOutcome> {
	const attemptId = crypto.randomUUID();
	let started: {
		workspaceId: string;
		chatSessionId: string;
		harnessSessionId: string;
	};
	const claimed = await cloudTrpcClient.chatMove.claim
		.mutate({ moveId, attemptId })
		.catch(async (error: unknown) => {
			// Another run, or an earlier one, already took it.
			if (isClaimed(error)) return null;
			await recordFailure(moveId, attemptId, error);
			throw error;
		});
	if (!claimed) return "held";
	try {
		const events = [];
		let afterSeq = 0;
		for (;;) {
			const page = await cloudTrpcClient.chatMove.events.query({
				moveId,
				afterSeq,
			});
			events.push(...page.events);
			if (page.nextAfterSeq === null) break;
			afterSeq = page.nextAfterSeq;
		}
		await host.teleport.importChat.mutate({ ...claimed, events });
		await cloudTrpcClient.chatMove.complete
			.mutate({ moveId, attemptId })
			.catch(async (error: unknown) => {
				const latest = await cloudTrpcClient.chatMove.latest
					.query({ chatSessionId: claimed.chatSessionId })
					.catch(() => null);
				if (
					latest?.id !== moveId ||
					latest.status !== "ready" ||
					latest.toWorkspaceId !== claimed.workspaceId
				)
					throw error;
			});
		started = {
			workspaceId: claimed.workspaceId,
			chatSessionId: claimed.chatSessionId,
			harnessSessionId: claimed.session.harnessSessionId,
		};
	} catch (error) {
		await recordFailure(moveId, attemptId, error);
		throw error;
	}
	// The chat already moved; one whose agent did not start resumes when opened.
	await host.teleport.continueChat.mutate(started).catch((error: unknown) => {
		console.warn("[chat-move] the moved chat's agent did not start", error);
	});
	return "done";
}

async function recordFailure(
	moveId: string,
	attemptId: string,
	error: unknown,
): Promise<void> {
	await cloudTrpcClient.chatMove.fail
		.mutate({
			moveId,
			attemptId,
			error:
				rawErrorMessage(error).slice(0, 2000) ||
				"The move to the device failed",
		})
		.catch((failError: unknown) =>
			console.warn(
				`[chat-move] could not record that move ${moveId} failed`,
				failError,
			),
		);
}

function isClaimed(error: unknown): boolean {
	return (
		typeof error === "object" &&
		error !== null &&
		"data" in error &&
		(error as { data?: { code?: string } }).data?.code === "CONFLICT"
	);
}
