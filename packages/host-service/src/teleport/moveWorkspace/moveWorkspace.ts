import { randomUUID } from "node:crypto";
import type { MachineSize } from "@superset/shared/billing";
import { environmentOpensRepository } from "@superset/shared/cloud-environments";
import { isMissingProcedureError } from "@superset/shared/missing-procedure-error";
import {
	type ChatSnapshot,
	keepMoveAlive,
	moveInventory,
} from "@superset/shared/move-book";
import { TRPCError } from "@trpc/server";
import type { ApiClient } from "../../types";
import { carryOutChatMove } from "./utils/carryOutChatMove";
import type { RelayHostClient } from "./utils/createRelayHostClient";

export type MoveDestination =
	| { kind: "cloud"; environmentId: string; machineSize?: MachineSize }
	| { kind: "computer"; hostId: string }
	/** A workspace that exists, on this computer or another: chats move into it, and no work is pushed. */
	| { kind: "workspace"; hostId: string; workspaceId: string };

/** What `teleport.prepareWorkspace` answers. */
export type PreparedWorkspace = {
	branch: string;
	commit?: string;
	chats: { chatSessionId: string; snapshot?: ChatSnapshot }[];
	skipped: { reason: string }[];
};

export type DestinationHost = Pick<
	RelayHostClient,
	"teleport" | "workspaces" | "workspace"
>;

type Target =
	| Extract<MoveDestination, { kind: "cloud" }>
	| {
			kind: "computer";
			hostId: string;
			host: DestinationHost;
			projectId: string;
	  }
	| {
			kind: "workspace";
			workspaceId: string;
			host: DestinationHost;
			branch: string;
	  };

export type WorkspaceMoveDeps = {
	api: ApiClient;
	organizationId: string;
	fromHostId: string;
	/** The GitHub repository the workspace's work is pushed to, as `owner/name`. */
	repositoryOf: (workspaceId: string) => Promise<string>;
	/** Stops, and stops no more agents, when `signal` says that the move ended. */
	prepare: (
		workspaceId: string,
		signal: AbortSignal,
		expectedRepository?: string,
	) => Promise<PreparedWorkspace>;
	/**
	 * The move did not take these chats. `reason` is null when the move may
	 * still be going at the destination, so their agents must not start here.
	 */
	releaseChats: (
		chatSessionIds: string[],
		reason: string | null,
	) => Promise<void>;
	destinationHost: (hostId: string) => Promise<DestinationHost>;
	heartbeatMs?: number;
	createPollMs?: number;
	createTimeoutMs?: number;
	newWorkspaceId?: () => string;
};

const CREATE_POLL_MS = 2_000;
// Sized for worktree adds on monorepo-scale repos, as the desktop's create waits.
const CREATE_TIMEOUT_MS = 10 * 60_000;

/**
 * Records a move of a workspace on this host, then carries it out in the
 * background: the work goes to one branch, a workspace starts from it at the
 * destination, and each chat moves on its own. Throws, with nothing changed,
 * when the destination cannot take the workspace. Returns once the move is
 * recorded; `done` settles when this host's part ends. Callers follow the
 * move through `workspaceMove.latest`.
 */
export async function beginWorkspaceMove(
	deps: WorkspaceMoveDeps,
	input: { workspaceId: string; name: string; destination: MoveDestination },
): Promise<{ workspaceMoveId: string; done: Promise<void> }> {
	const { destination } = input;
	const repository =
		destination.kind === "workspace"
			? undefined
			: await deps.repositoryOf(input.workspaceId);
	const target =
		destination.kind === "workspace"
			? await existingWorkspace(deps, destination)
			: await resolveTarget(deps, destination, repository ?? "");
	const { workspaceMoveId } = await deps.api.workspaceMove.begin.mutate({
		fromWorkspaceId: input.workspaceId,
		fromHostId: deps.fromHostId,
		...(destination.kind === "cloud" ? {} : { toHostId: destination.hostId }),
		...(destination.kind === "workspace" ? { chatsOnly: true } : {}),
	});
	const done = carryOut(deps, {
		...input,
		workspaceMoveId,
		target,
		repository,
	});
	done.catch((error: unknown) =>
		console.warn(`[workspace-move] move ${workspaceMoveId} failed`, error),
	);
	return { workspaceMoveId, done };
}

async function existingWorkspace(
	deps: WorkspaceMoveDeps,
	destination: Extract<MoveDestination, { kind: "workspace" }>,
): Promise<Target> {
	const host = await deps.destinationHost(destination.hostId);
	const workspace = await host.workspace.get
		.query({ id: destination.workspaceId })
		.catch((error: unknown) => {
			if (codeOf(error) === "NOT_FOUND") {
				throw cannotMove("That workspace is not on that device");
			}
			throw error;
		});
	return {
		kind: "workspace",
		workspaceId: destination.workspaceId,
		host,
		branch: workspace.branch,
	};
}

async function resolveTarget(
	deps: WorkspaceMoveDeps,
	destination: Exclude<MoveDestination, { kind: "workspace" }>,
	repository: string,
): Promise<Target> {
	if (destination.kind === "cloud") {
		const environment = await deps.api.environment.get.query({
			id: destination.environmentId,
		});
		if (!environmentOpensRepository(environment, repository)) {
			throw cannotMove(`That cloud environment does not open ${repository}`);
		}
		return destination;
	}
	const host = await deps.destinationHost(destination.hostId);
	const { projectId } = await host.teleport.findProject
		.query({ repositoryFullName: repository })
		.catch((error: unknown) => {
			if (isMissingProcedureError(error)) {
				throw cannotMove(
					"Update Paradev on that device to move workspaces to it",
				);
			}
			throw error;
		});
	if (!projectId) {
		throw cannotMove(`Add ${repository} as a project on that device first`);
	}
	return { kind: "computer", hostId: destination.hostId, host, projectId };
}

function cannotMove(message: string): TRPCError {
	return new TRPCError({ code: "PRECONDITION_FAILED", message });
}

async function carryOut(
	deps: WorkspaceMoveDeps,
	input: {
		workspaceMoveId: string;
		workspaceId: string;
		name: string;
		target: Target;
		repository?: string;
	},
): Promise<void> {
	const { api, organizationId } = deps;
	const { workspaceMoveId, target } = input;
	const leaving: string[] = [];
	const moved = await keepMoveAlive({
		workspaceMoveId,
		intervalMs: deps.heartbeatMs,
		heartbeat: (id) =>
			api.workspaceMove.heartbeat.mutate({ workspaceMoveId: id }),
		work: async (signal) => {
			signal.throwIfAborted();
			const prepared = await deps.prepare(
				input.workspaceId,
				signal,
				input.repository,
			);
			const chatSessionIds = prepared.chats.map((chat) => chat.chatSessionId);
			if (signal.aborted) {
				// The move ended while this host prepared, and the handler below ran before these chats were known.
				await deps.releaseChats(chatSessionIds, abandonReason(signal.reason));
				signal.throwIfAborted();
			}
			leaving.push(...chatSessionIds);
			if (target.kind === "cloud") {
				const created = await api.cloudWorkspace.create.mutate({
					organizationId,
					environmentId: target.environmentId,
					machineSize: target.machineSize,
					name: input.name,
					branch: prepared.branch,
					move: { workspaceMoveId, chatSessionIds, ...moveInventory(prepared) },
				});
				return {
					refused: created.skippedChats.map((chat) => chat.chatSessionId),
					chatMoves: [],
					host: null,
				};
			}
			if (target.kind === "workspace") {
				if (chatSessionIds.length === 0) {
					throw new Error(whyNoChat(prepared.skipped[0]?.reason));
				}
				const attached = await api.workspaceMove.attach.mutate({
					workspaceMoveId,
					toWorkspaceId: target.workspaceId,
					branch: target.branch,
					...moveInventory(prepared),
					chatSessionIds,
				});
				return {
					refused: attached.skipped.map((chat) => chat.chatSessionId),
					chatMoves: attached.moves,
					host: target.host,
				};
			}
			const { host, projectId } = target;
			await host.teleport.fetchBranch.mutate({
				projectId,
				branch: prepared.branch,
				expectedCommit: prepared.commit,
			});
			signal.throwIfAborted();
			const toWorkspaceId = (deps.newWorkspaceId ?? randomUUID)();
			await host.workspaces.createEnqueued.mutate({
				id: toWorkspaceId,
				projectId,
				branch: prepared.branch,
				skipBranchPrefix: true,
				name: input.name,
			});
			await waitForWorkspace(host, toWorkspaceId, signal, deps);
			signal.throwIfAborted();
			const attached = await api.workspaceMove.attach.mutate({
				workspaceMoveId,
				toWorkspaceId,
				branch: prepared.branch,
				chatSessionIds,
				...moveInventory(prepared),
			});
			return {
				refused: attached.skipped.map((chat) => chat.chatSessionId),
				chatMoves: attached.moves,
				host,
			};
		},
	}).catch(async (error: unknown) => {
		const reason = abandonReason(error);
		const moved = new Set<string>();
		const ended = await api.workspaceMove.abandon
			.mutate({ workspaceMoveId, error: reason })
			.then(({ movedChatSessionIds }) => {
				for (const id of movedChatSessionIds ?? []) moved.add(id);
				return api.workspaceMove.latest.query({
					workspaceId: input.workspaceId,
				});
			})
			.then(
				(latest) =>
					latest?.id === workspaceMoveId && latest.status === "failed",
				(abandonError: unknown) => {
					console.warn(
						`[workspace-move] could not record that move ${workspaceMoveId} stopped`,
						abandonError,
					);
					return false;
				},
			);
		await deps.releaseChats(
			leaving.filter((id) => !moved.has(id)),
			ended ? reason : null,
		);
		throw error;
	});
	await deps.releaseChats(
		moved.refused,
		"The destination did not take this chat",
	);
	const { host } = moved;
	if (!host) return;
	for (const { moveId, chatSessionId } of moved.chatMoves) {
		await carryOutChatMove({ api, host, moveId }).catch(
			async (error: unknown) => {
				console.warn(`[workspace-move] chat move ${moveId} failed`, error);
				const stayed = await api.chatMove.latest.query({ chatSessionId }).then(
					(latest) => latest?.id === moveId && latest.status === "failed",
					() => false,
				);
				await deps.releaseChats(
					[chatSessionId],
					stayed ? abandonReason(error) : null,
				);
			},
		);
	}
}

async function waitForWorkspace(
	host: DestinationHost,
	workspaceId: string,
	signal: AbortSignal,
	deps: Pick<WorkspaceMoveDeps, "createPollMs" | "createTimeoutMs">,
): Promise<void> {
	const pollMs = deps.createPollMs ?? CREATE_POLL_MS;
	const deadline = Date.now() + (deps.createTimeoutMs ?? CREATE_TIMEOUT_MS);
	while (Date.now() < deadline) {
		signal.throwIfAborted();
		const found = await host.workspace.get
			.query({ id: workspaceId })
			.then(() => true)
			.catch((error: unknown) => {
				if (codeOf(error) === "NOT_FOUND") return false;
				throw error;
			});
		if (found) return;
		await new Promise((resolve) => setTimeout(resolve, pollMs));
	}
	throw new Error("Timed out waiting for the device to create the workspace");
}

function whyNoChat(reason: string | undefined): string {
	if (reason === "unsupported_agent") return "Only Claude chats move";
	if (reason === "not_started") {
		return "The chat's agent has not started a session, so there is nothing to move";
	}
	if (reason === "moved_away") return "The chat already moved away";
	return "The chat could not be made ready to move";
}

function abandonReason(error: unknown): string {
	const message = error instanceof Error ? error.message : String(error);
	return message.slice(0, 2000) || "The move could not start";
}

function codeOf(error: unknown): string | undefined {
	if (typeof error !== "object" || error === null) return undefined;
	const { data, code } = error as { data?: { code?: string }; code?: unknown };
	return data?.code ?? (typeof code === "string" ? code : undefined);
}
