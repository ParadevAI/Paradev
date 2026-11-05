import {
	deriveWorkspaceBranchFromPrompt,
	deriveWorkspaceTitleFromPrompt,
} from "@superset/shared/workspace-launch";
import { getProjectIncludingDeleted } from "../../../../projects/local-project-store";
import { createGitEnvResolver } from "../../../../runtime/git/git";
import type { HostServiceContext } from "../../../../types";
import { getHostWorkerPool } from "../../../../workers/host-worker-pool";
import {
	gitAutomaticBranchRenamableTask,
	gitRenameBranchTask,
} from "../../../../workers/tasks/git";
import { isTombstoned } from "../../../../workspaces/archive-state";
import {
	getLocalWorkspace,
	updateLocalWorkspace,
} from "../../../../workspaces/local-workspace-store";
import {
	getWorkspaceNamingState,
	setWorkspaceNamingState,
	type WorkspaceNamingState,
} from "../../../../workspaces/workspace-naming-state";
import {
	cancelAndWaitWorkspaceTitleCommit,
	cancelWorkspaceTitleJob,
	commitWorkspaceTitleJob,
	deferWorkspaceTitleJob,
	hasWorkspaceTitleJob,
	queueWorkspaceTitleJob,
} from "../../../../workspaces/workspace-title-jobs";
import { gitStatusStore } from "../../git/utils/git-status-store";
import { resolveGithubRepo } from "../shared/project-helpers";
import {
	canNameWithAgent,
	type GeneratedWorkspaceNames,
	generateWorkspaceNamesFromPrompt,
	resolveGeneratedBranchName,
	trimTitle,
} from "./ai-workspace-names";
import { listBranchNames } from "./list-branch-names";
import { resolveNamingInstructions } from "./naming-instructions";
import { findGitHubReferences, resolveNamingLinks } from "./naming-links";
import { deduplicateBranchName } from "./sanitize-branch";

const MAX_NAMING_ATTEMPTS = 3;

export const namingTimings = {
	chatTitleWaitMs: 15_000,
};
const GIT_TASK_TIMEOUT_MS = 10_000;

export interface NamingDecision {
	/** Title to apply now; null keeps the current one. */
	title: string | null;
	/** Generated branch name to rename the automatic branch to; null keeps it. */
	branchName: string | null;
	/** Keep the row eligible for another attempt. */
	pending: boolean;
	/** Names never came and no attempt will follow. */
	gaveUp: boolean;
}

/** The naming policy, free of I/O so its cases read as a table. */
export function decideNaming(input: {
	names: GeneratedWorkspaceNames | null;
	/** null: the branch probe failed, so nothing is known about the branch. */
	canRenameBranch: boolean | null;
	/** 1-based number of the attempt being decided. */
	attempt: number;
	prompt: string;
	hasAgent: boolean;
	hasAgentReply: boolean;
}): NamingDecision {
	const { names, canRenameBranch, attempt, hasAgent, hasAgentReply } = input;
	const moreAttempts = hasAgent && attempt < MAX_NAMING_ATTEMPTS;
	if (!names?.title || canRenameBranch === null) {
		return {
			title:
				attempt === 1
					? trimTitle(deriveWorkspaceTitleFromPrompt(input.prompt)) || null
					: null,
			branchName: null,
			pending: moreAttempts,
			gaveUp: !moreAttempts,
		};
	}
	// A vague prompt gets its guessed title now and a refinement with the
	// agent's first reply on the next turn; the branch waits for that pass.
	const refine = names.vague === true && !hasAgentReply && moreAttempts;
	return {
		title: names.title,
		branchName:
			canRenameBranch && !refine && names.branchName ? names.branchName : null,
		pending: refine,
		gaveUp: false,
	};
}

/** The project's live GitHub remote, for resolving bare `#123`; null when it has none. */
async function projectGithubRepo(
	ctx: HostServiceContext,
	projectId: string | undefined,
): Promise<{ owner: string; name: string } | null> {
	if (!projectId) return null;
	return resolveGithubRepo(ctx, projectId).then(
		(repo) => ({ owner: repo.owner, name: repo.name }),
		() => null,
	);
}

/** The live row and its naming state, while naming is still owed. */
function pendingNaming(ctx: HostServiceContext, workspaceId: string) {
	const row = getLocalWorkspace(ctx.db, workspaceId);
	const naming = getWorkspaceNamingState(ctx.db, workspaceId);
	return row && !isTombstoned(row) && naming ? { row, naming } : null;
}

/**
 * Off-loop git for the naming job: credential env resolves on the loop (it
 * needs the provider), the git subprocesses run in the host worker pool.
 * A mutable object so tests can patch single operations.
 */
export const namingGitOps = {
	async canRenameAutomaticBranch(
		ctx: HostServiceContext,
		worktreePath: string,
		branch: string,
	): Promise<boolean> {
		const gitEnv = await createGitEnvResolver(ctx.credentials)(worktreePath);
		const { renamable } = await getHostWorkerPool().run(
			gitAutomaticBranchRenamableTask,
			{ worktreePath, branch, gitEnv },
			{ timeoutMs: GIT_TASK_TIMEOUT_MS },
		);
		return renamable;
	},

	async renameBranch(
		ctx: HostServiceContext,
		worktreePath: string,
		from: string,
		to: string,
	): Promise<void> {
		const gitEnv = await createGitEnvResolver(ctx.credentials)(worktreePath);
		await getHostWorkerPool().run(
			gitRenameBranchTask,
			{ worktreePath, from, to, gitEnv },
			{ timeoutMs: GIT_TASK_TIMEOUT_MS },
		);
	},
};

/**
 * Runs one naming attempt for a workspace that still owes one (see
 * `workspace-naming-state`). Creation queues the first attempt and agent
 * events queue the rest (`continueWorkspaceNaming`). Every write re-checks
 * the state, so a user rename in the meantime always wins.
 */
export function scheduleWorkspaceNaming(
	ctx: HostServiceContext,
	workspaceId: string,
	{ agentReply, chatTitle }: { agentReply?: string; chatTitle?: string } = {},
): void {
	queueWorkspaceTitleJob(ctx.db, workspaceId, async (isCurrent, signal) => {
		const pending = pendingNaming(ctx, workspaceId);
		if (!pending) return;
		const { row, naming } = pending;
		const prompt = naming.prompt;
		// An agent with no headless mode names nothing; its workspace keeps
		// the prompt title without retries or a failure notice.
		const agent =
			naming.agent && canNameWithAgent(ctx.db, naming.agent)
				? naming.agent
				: undefined;
		const project = row.projectId
			? getProjectIncludingDeleted(ctx.db, row.projectId)
			: undefined;
		const links =
			agent && !chatTitle
				? await resolveNamingLinks(
						ctx,
						findGitHubReferences(
							prompt,
							await projectGithubRepo(ctx, project?.id),
						),
					)
				: undefined;
		if (!isCurrent()) return;
		const names = chatTitle
			? { title: chatTitle, branchName: branchNameFromTitle(chatTitle) }
			: await generateWorkspaceNamesFromPrompt(
					prompt,
					agent ? { db: ctx.db, agent } : undefined,
					await resolveNamingInstructions(ctx.api, project),
					signal,
					false,
					{ agentReply, links },
				);
		if (!isCurrent()) return;
		const current = pendingNaming(ctx, workspaceId);
		if (!current) return;

		const oldBranch = current.naming.branch;
		const branchStillAutomatic =
			!!project && !!oldBranch && current.row.branch === oldBranch;
		// A failed probe (git lock, hung index) says nothing about the branch,
		// so the attempt counts as failed and the next turn tries again.
		const canRenameBranch =
			branchStillAutomatic && names?.branchName
				? await namingGitOps
						.canRenameAutomaticBranch(ctx, current.row.worktreePath, oldBranch)
						.catch((error) => {
							console.warn("[workspace-title] branch probe failed", error);
							return chatTitle ? false : null;
						})
				: false;
		if (!isCurrent() || !pendingNaming(ctx, workspaceId)) return;

		const attempt = current.naming.attempts + 1;
		const decision = decideNaming({
			names,
			canRenameBranch,
			attempt,
			prompt,
			hasAgent: !!agent,
			hasAgentReply: !!agentReply || !!chatTitle,
		});
		const state: WorkspaceNamingState | null = decision.pending
			? { ...current.naming, attempts: attempt, agent: agent ?? null }
			: null;
		if (decision.gaveUp && agent) {
			ctx.eventBus.broadcastWorkspaceNamingFailed({
				workspaceId,
				name: decision.title ?? current.row.name,
				occurredAt: Date.now(),
			});
		}
		if (decision.branchName && decision.title && project && oldBranch) {
			try {
				await renameAutomaticBranch(ctx, {
					workspaceId,
					worktreePath: current.row.worktreePath,
					repoPath: project.repoPath,
					oldBranch,
					branchName: decision.branchName,
					title: decision.title,
					state,
					isCurrent,
				});
				return;
			} catch (error) {
				console.warn("[workspace-title] branch rename failed", error);
			}
		}
		if (!isCurrent() || !pendingNaming(ctx, workspaceId)) return;
		updateLocalWorkspace(ctx, workspaceId, {
			...(decision.title ? { name: decision.title } : {}),
			autoNaming: state,
		});
	});
}

async function renameAutomaticBranch(
	ctx: HostServiceContext,
	input: {
		workspaceId: string;
		worktreePath: string;
		repoPath: string;
		oldBranch: string;
		branchName: string;
		title: string;
		state: WorkspaceNamingState | null;
		isCurrent: () => boolean;
	},
): Promise<void> {
	const { workspaceId, oldBranch, isCurrent } = input;
	const slash = oldBranch.lastIndexOf("/");
	const { prefixedCandidate } = resolveGeneratedBranchName({
		candidate: `${input.branchName}-${workspaceId.slice(0, 8)}`,
		branchPrefix: slash > 0 ? oldBranch.slice(0, slash) : undefined,
		oldBranchName: oldBranch,
	});
	const branches = await listBranchNames(ctx, input.repoPath);
	if (!isCurrent()) return;
	const target = deduplicateBranchName(
		prefixedCandidate,
		branches.filter((branch) => branch !== oldBranch),
	);
	await commitWorkspaceTitleJob(ctx.db, workspaceId, async () => {
		if (!isCurrent() || !pendingNaming(ctx, workspaceId)) return;
		await namingGitOps.renameBranch(ctx, input.worktreePath, oldBranch, target);
		gitStatusStore.recordChange(workspaceId, undefined);
		updateLocalWorkspace(ctx, workspaceId, {
			name: input.title,
			branch: target,
			autoNaming: input.state,
		});
	});
}

const TITLE_BRANCH_MAX = 30;

/** A branch slug of the title's leading whole words. */
export function branchNameFromTitle(title: string): string {
	const words = deriveWorkspaceBranchFromPrompt(title, 200).split("-");
	let slug = "";
	for (const word of words) {
		const next = slug ? `${slug}-${word}` : word;
		if (next.length > TITLE_BRANCH_MAX) break;
		slug = next;
	}
	return slug || words[0]?.slice(0, TITLE_BRANCH_MAX) || "";
}

const PLACEHOLDER_TITLE =
	/^(untitled|(new|child) (session|thread|chat|conversation))(\s*[-\u2013:]\s*.*)?$/i;
const ECHO_MIN_LENGTH = 60;

function normalizeTitleText(text: string): string {
	return text.replace(/\s+/g, " ").trim().toLowerCase();
}

/**
 * An agent with no title of its own reports the raw first prompt, whole or
 * cut short, or a placeholder such as "New session - 2026-01-01T00:00:00Z".
 * A short title that happens to open the prompt is still a title.
 */
export function isUsableChatTitle(title: string, prompt: string): boolean {
	const text = normalizeTitleText(title);
	const cut = text.replace(/(\u2026|\.\.\.)$/, "").trim();
	const whole = normalizeTitleText(prompt);
	if (cut === "" || PLACEHOLDER_TITLE.test(text)) return false;
	if (!whole.startsWith(cut)) return true;
	return cut !== whole && cut === text && cut.length < ECHO_MIN_LENGTH;
}

/**
 * Names a chat-launched workspace from the title its agent gave the session.
 * It replaces a headless attempt still running, and does nothing once the
 * workspace is named or the user renamed it.
 */
export async function nameWorkspaceFromChatTitle(
	ctx: HostServiceContext,
	workspaceId: string,
	chatSessionId: string,
	rawTitle: string,
): Promise<void> {
	const naming = pendingNaming(ctx, workspaceId)?.naming;
	if (!naming?.chat) return;
	if (naming.chatSessionId && naming.chatSessionId !== chatSessionId) return;
	const chatTitle = trimTitle(rawTitle);
	if (!chatTitle) return;
	if (!isUsableChatTitle(rawTitle, naming.prompt)) return;
	if (!isUsableChatTitle(chatTitle, naming.prompt)) return;
	await cancelAndWaitWorkspaceTitleCommit(ctx.db, workspaceId);
	scheduleWorkspaceNaming(ctx, workspaceId, { chatTitle });
}

/**
 * Starts naming for a new workspace. A chat's agent titles its own session
 * a few seconds in, so a chat launch waits for that title; the headless call
 * runs when none came in time, or when the first turn ends before it.
 */
export function startWorkspaceNaming(
	ctx: HostServiceContext,
	workspaceId: string,
	state: WorkspaceNamingState,
): void {
	setWorkspaceNamingState(ctx.db, workspaceId, state);
	if (!state.chat) {
		scheduleWorkspaceNaming(ctx, workspaceId);
		return;
	}
	deferWorkspaceTitleJob(
		ctx.db,
		workspaceId,
		namingTimings.chatTitleWaitMs,
		() => {
			const naming = pendingNaming(ctx, workspaceId)?.naming;
			if (naming?.attempts === 0 && !hasWorkspaceTitleJob(ctx.db, workspaceId))
				scheduleWorkspaceNaming(ctx, workspaceId);
		},
	);
}

/**
 * The first launch returned. Its chat is the only one whose title names the
 * workspace; with no chat (a terminal, or a failed launch) no title will come.
 */
export function firstLaunchSettled(
	ctx: HostServiceContext,
	workspaceId: string,
	chatSessionId: string | undefined,
): void {
	const naming = pendingNaming(ctx, workspaceId)?.naming;
	if (!naming?.chat) return;
	if (chatSessionId) {
		naming.chatSessionId = chatSessionId;
		return;
	}
	if (naming.attempts > 0) return;
	naming.chat = false;
	cancelWorkspaceTitleJob(ctx.db, workspaceId);
	scheduleWorkspaceNaming(ctx, workspaceId);
}

/**
 * Agent-event follow-ups to the attempt creation queued: a Start runs a
 * first attempt that never ran (the queue was full), and each Stop retries
 * a failed or vague attempt with the agent's reply. A Stop during a running
 * attempt queues behind it, so a quick first turn's reply still counts.
 * A chat launch's Start runs nothing: it is still waiting for the title.
 */
export function continueWorkspaceNaming(
	ctx: HostServiceContext,
	workspaceId: string,
	event: { eventType: string; agentReply?: string },
): void {
	const pending = pendingNaming(ctx, workspaceId);
	if (!pending) return;
	const { chat, attempts } = pending.naming;
	if (event.eventType === "Start") {
		if (chat || attempts > 0 || hasWorkspaceTitleJob(ctx.db, workspaceId))
			return;
	} else if (event.eventType !== "Stop") return;
	scheduleWorkspaceNaming(ctx, workspaceId, { agentReply: event.agentReply });
}
