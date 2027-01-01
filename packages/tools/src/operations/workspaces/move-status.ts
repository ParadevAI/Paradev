import { WORKSPACE_MOVE_IN_FLIGHT } from "@superset/shared/move-book";
import { z } from "zod";
import type { ToolContext } from "../../context";
import { ToolError } from "../../errors";
import { defineOperation } from "../../operation";
import { waitTimeoutInput } from "../wait-timeout";

const POLL_MS = 3_000;

const input = z.object({
	id: z
		.string()
		.uuid()
		.describe(
			"UUID of the workspace that moved, or of the workspace it moved into.",
		),
	wait: z
		.boolean()
		.optional()
		.describe("Block until the move ends instead of answering at once."),
	timeoutSeconds: waitTimeoutInput,
});

export const workspacesMoveStatus = defineOperation({
	name: "workspaces_move_status",
	cli: ["workspaces", "move-status"],
	title: "Get workspace move status",
	description:
		"Where the person's newest move out of or into a workspace stands (see workspaces_move). `status` is `pending` while the work is pushed and the destination is made, `moving` while the chats move, then `ready`, `partial` (some chats did not move and stay where they were) or `failed` (the workspace stays where it was; `error` says why). `toWorkspaceId` is the new workspace once it exists, on host `toHostId`, or in the cloud when that is null. `wait: true` blocks until the move ends.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: false,
	},
	input,
	async run(input, ctx) {
		const move = await latestMove(ctx, input.id);
		if (!input.wait) return move;
		return waitForMoveEnd({
			first: move,
			read: () => latestMove(ctx, input.id),
			timeoutSeconds: input.timeoutSeconds,
			signal: ctx.signal,
		});
	},
	summary: (move) => {
		const destination = move.toHostId ? `host ${move.toHostId}` : "the cloud";
		const into = move.toWorkspaceId ? `, workspace ${move.toWorkspaceId}` : "";
		const chats = `${move.chats.ready}/${move.chats.total} chats moved`;
		const error = move.error ? `: ${move.error}` : "";
		return `Move to ${destination}${into} is ${move.status} (${chats})${error}`;
	},
});

type MoveStatus = Awaited<ReturnType<typeof latestMove>>;

async function latestMove(ctx: ToolContext, workspaceId: string) {
	const move = await ctx.api.workspaceMove.latest.query({ workspaceId });
	if (!move) {
		throw new ToolError(`You have not moved workspace ${workspaceId}`);
	}
	return {
		workspaceMoveId: move.id,
		status: move.status,
		error: move.error,
		fromWorkspaceId: move.fromWorkspaceId,
		toWorkspaceId: move.toWorkspaceId,
		toHostId: move.toHostId,
		branch: move.branch,
		chats: move.chats,
		createdAt: move.createdAt,
	};
}

function inFlight(move: Pick<MoveStatus, "status">): boolean {
	return (WORKSPACE_MOVE_IN_FLIGHT as readonly string[]).includes(move.status);
}

export async function waitForMoveEnd<Move extends Pick<MoveStatus, "status">>({
	first,
	read,
	timeoutSeconds,
	signal,
	pollMs = POLL_MS,
}: {
	first: Move;
	read: () => Promise<Move>;
	timeoutSeconds: number;
	signal?: AbortSignal;
	pollMs?: number;
}): Promise<Move> {
	const deadline = Date.now() + timeoutSeconds * 1000;
	let move = first;
	while (inFlight(move)) {
		signal?.throwIfAborted();
		const remaining = deadline - Date.now();
		if (remaining <= 0) {
			throw new ToolError(
				`Timed out after ${timeoutSeconds}s; the move is ${move.status}`,
				"Wait longer, or read it again later",
			);
		}
		await new Promise((resolve) =>
			setTimeout(resolve, Math.min(pollMs, remaining)),
		);
		move = await read();
	}
	return move;
}
