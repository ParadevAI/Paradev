import { z } from "zod";
import { cursorSchema } from "./cursor";
import { goalActionSchema, sideChatSchema } from "./envelope";
import { decisionSchema, userContentSchema } from "./items";

const commandBaseFields = {
	commandId: z.uuid(),
	sessionId: z.string().min(1),
};

/** A start `modeId` asking for no harness default: the agent opens in its own mode. */
export const AGENT_DEFAULT_MODE = "agent-default";

export const createSessionInputSchema = z.object({
	commandId: z.uuid(),
	workspaceId: z.string().min(1),
	harness: z.string().min(1),
	/** The host agent config to launch with, so its env (account, config dir) applies. */
	agentConfigId: z.string().min(1).optional(),
	modeId: z.string().optional(),
	modelId: z.string().optional(),
	effortId: z.string().optional(),
	/** `on`, `ultrafast` or `off`, carried by a fork or rewind from the source chat. */
	fast: z.string().optional(),
	/** The model, effort and mode sent here are the user's own picks, so later chats start on them too. */
	rememberSelections: z.boolean().optional(),
	/** The mode to start in when neither the request nor the user's remembered picks name one. */
	fallbackModeId: z.string().optional(),
	resume: z
		.object({
			harnessSessionId: z.string().min(1),
			/** The stopped chat this one takes over; a failed last turn carries over. */
			replacesSessionId: z.string().min(1).optional(),
		})
		.optional(),
	terminalId: z.string().min(1).optional(),
	/** `terminalId` names one launch: the chat already made for it in this workspace is returned, also after the host restarted. */
	reuseLaunchChat: z.boolean().optional(),
	/** Starts a side chat over, in its ask-only mode unless `modeId` names another. */
	sideChat: sideChatSchema.optional(),
});
export type CreateSessionInput = z.infer<typeof createSessionInputSchema>;

export const promptInputSchema = z.object({
	...commandBaseFields,
	clientId: z.string().min(1),
	content: z.array(userContentSchema).min(1),
	steer: z.object({ expectedTurnId: z.string().min(1) }).optional(),
	/** Joins the running turn only when the agent can take it; otherwise the prompt is queued and the turn keeps running. */
	softSteer: z.object({ expectedTurnId: z.string().min(1) }).optional(),
	snapshotWorktree: z.boolean().optional(),
});
export type PromptInput = z.infer<typeof promptInputSchema>;

export const steerInputSchema = z.object({
	...commandBaseFields,
	expectedTurnId: z.string().min(1),
	content: z.array(userContentSchema).min(1),
});
export type SteerInput = z.infer<typeof steerInputSchema>;

export const queuedPromptInputSchema = z.object({
	...commandBaseFields,
	itemId: z.string().min(1),
});
export type QueuedPromptInput = z.infer<typeof queuedPromptInputSchema>;

export const updateQueuedPromptInputSchema = z.object({
	...commandBaseFields,
	itemId: z.string().min(1),
	content: z.array(userContentSchema).min(1),
});
export type UpdateQueuedPromptInput = z.infer<
	typeof updateQueuedPromptInputSchema
>;

export const resumeQueueInputSchema = z.object(commandBaseFields);
export type ResumeQueueInput = z.infer<typeof resumeQueueInputSchema>;

/**
 * What to do about a usage limit: `resume` continues now, `dismiss` drops the
 * notice and leaves the queue as it is, and the two scheduling actions arm or
 * disarm the host continuing the session once the limit resets.
 */
export const usageLimitActionSchema = z.enum([
	"resume",
	"dismiss",
	"resume_at_reset",
	"cancel_resume_at_reset",
]);
export type UsageLimitAction = z.infer<typeof usageLimitActionSchema>;

export const respondToUsageLimitInputSchema = z.object({
	...commandBaseFields,
	action: usageLimitActionSchema,
});
export type RespondToUsageLimitInput = z.infer<
	typeof respondToUsageLimitInputSchema
>;

export const cancelTurnInputSchema = z.object({
	...commandBaseFields,
	turnId: z.string().min(1),
	pauseQueue: z.boolean().optional(),
});
export type CancelTurnInput = z.infer<typeof cancelTurnInputSchema>;

export const stopBackgroundTaskInputSchema = z.object({
	...commandBaseFields,
	taskId: z.string().min(1),
});
export type StopBackgroundTaskInput = z.infer<
	typeof stopBackgroundTaskInputSchema
>;

export const controlGoalInputSchema = z.object({
	...commandBaseFields,
	action: goalActionSchema.exclude(["resume"]),
});
export type ControlGoalInput = z.infer<typeof controlGoalInputSchema>;

export const steerSubagentInputSchema = z.object({
	...commandBaseFields,
	taskId: z.string().min(1),
	content: z.array(userContentSchema).min(1),
});
export type SteerSubagentInput = z.infer<typeof steerSubagentInputSchema>;

export const backgroundSubagentInputSchema = z.object({
	...commandBaseFields,
	taskId: z.string().min(1),
});
export type BackgroundSubagentInput = z.infer<
	typeof backgroundSubagentInputSchema
>;

export const respondToApprovalInputSchema = z.object({
	...commandBaseFields,
	approvalId: z.string().min(1),
	decision: decisionSchema,
});
export type RespondToApprovalInput = z.infer<
	typeof respondToApprovalInputSchema
>;

export const setModeInputSchema = z.object({
	...commandBaseFields,
	modeId: z.string().min(1),
});
export type SetModeInput = z.infer<typeof setModeInputSchema>;

export const setModelInputSchema = z.object({
	...commandBaseFields,
	modelId: z.string().min(1),
});
export type SetModelInput = z.infer<typeof setModelInputSchema>;

export const setConfigOptionInputSchema = z.object({
	...commandBaseFields,
	configId: z.string().min(1),
	value: z.string().min(1),
	/** Resolve once the agent has taken the change, and fail if it refused it. */
	confirm: z.boolean().optional(),
});
export type SetConfigOptionInput = z.infer<typeof setConfigOptionInputSchema>;

export const forkSessionInputSchema = z.object({
	...commandBaseFields,
	fromItemId: z.string().min(1).optional(),
	harness: z.string().min(1).optional(),
	terminalId: z.string().min(1).optional(),
	/** Makes the copy a side chat, which starts in a mode that changes no files. Fails if the agent does not take it. */
	sideChat: z.object({ title: z.string().optional() }).optional(),
});
export type ForkSessionInput = z.infer<typeof forkSessionInputSchema>;

/**
 * Opens a new session holding the conversation before `itemId` and sends
 * `prompt` there. An agent that cannot fork at that message also gets
 * `handoffPrompt`, as a hidden part of the same prompt.
 */
export const rewindSessionInputSchema = z.object({
	...commandBaseFields,
	itemId: z.string().min(1),
	prompt: z.string().min(1),
	handoffPrompt: z.string().min(1).optional(),
	modeId: z.string().optional(),
	modelId: z.string().optional(),
	effortId: z.string().optional(),
	snapshotWorktree: z.boolean().optional(),
});
export type RewindSessionInput = z.infer<typeof rewindSessionInputSchema>;

/**
 * Stops the session's harness process. The transcript stays readable; only the
 * live agent goes away, so a later `createSession` with `resume` picks it back
 * up. Closing an already-stopped session is not an error.
 */
export const closeSessionInputSchema = z.object({
	sessionId: z.string().min(1),
	/** A person closed the chat, not a restart or cleanup: other clients drop its tabs instead of restarting it. */
	userClosed: z.boolean().optional(),
});
export type CloseSessionInput = z.infer<typeof closeSessionInputSchema>;

export const getSessionInputSchema = z.object({ sessionId: z.string().min(1) });
export type GetSessionInput = z.infer<typeof getSessionInputSchema>;

/** What a turn changed in the worktree; `live` compares a running turn with the files now. */
export const getTurnChangesInputSchema = z.object({
	sessionId: z.string().min(1),
	turnId: z.string().min(1),
	live: z.boolean().optional(),
	/** The turn's tool call ids, which find it again after the chat resumed. */
	anchorItemIds: z.array(z.string().min(1)).max(100).optional(),
});
export type GetTurnChangesInput = z.infer<typeof getTurnChangesInputSchema>;

/** Puts files a turn changed back as the turn found them; the chat stays as it is. */
export const undoTurnFilesInputSchema = z.object({
	...commandBaseFields,
	turnId: z.string().min(1),
	paths: z.array(z.string().min(1)).min(1),
	anchorItemIds: z.array(z.string().min(1)).max(100).optional(),
});
export type UndoTurnFilesInput = z.infer<typeof undoTurnFilesInputSchema>;

export const listSessionsInputSchema = z.object({
	workspaceId: z.string().min(1).optional(),
	limit: z.number().int().positive().max(200).default(50),
	/** Keeps sessions whose title contains this, case-insensitively, before the limit. */
	query: z.string().max(200).optional(),
});
export type ListSessionsInput = z.infer<typeof listSessionsInputSchema>;

/**
 * Native harness history for the resume picker. Additive: this does not change
 * `listSessions`, which stays the journal of sessions this app has opened.
 */
export const discoverSessionsInputSchema = z.object({
	workspaceId: z.string().min(1),
	harness: z.string().min(1),
	/** The host agent config whose account the native history belongs to. */
	agentConfigId: z.string().min(1).optional(),
	/** Opaque page token from a previous `nextCursor`. Not a journal cursor. */
	cursor: z.string().min(1).optional(),
});
export type DiscoverSessionsInput = z.infer<typeof discoverSessionsInputSchema>;

export const discoveredSessionSchema = z.object({
	sessionId: z.string().min(1),
	cwd: z.string().min(1),
	title: z.string().optional(),
	/** RFC 3339 timestamp from the harness, when it sent one. */
	updatedAt: z.string().optional(),
});
export type DiscoveredSession = z.infer<typeof discoveredSessionSchema>;

export const discoverSessionsResultSchema = z.object({
	/** False when this harness cannot list its own history. Not an error. */
	supported: z.boolean(),
	sessions: z.array(discoveredSessionSchema),
	nextCursor: z.string().min(1).optional(),
});
export type DiscoverSessionsResult = z.infer<
	typeof discoverSessionsResultSchema
>;

export const getItemsInputSchema = z.object({
	sessionId: z.string().min(1),
	before: cursorSchema.optional(),
	limit: z.number().int().positive().max(500).default(200),
	nestedSubagents: z.boolean().optional(),
});
export type GetItemsInput = z.infer<typeof getItemsInputSchema>;

export const getOutlineInputSchema = z.object({
	sessionId: z.string().min(1),
	nestedSubagents: z.boolean().optional(),
});
export type GetOutlineInput = z.infer<typeof getOutlineInputSchema>;

export const getItemBodiesInputSchema = z.object({
	sessionId: z.string().min(1),
	itemIds: z.array(z.string().min(1)).min(1).max(100),
	nestedSubagents: z.boolean().optional(),
});
export type GetItemBodiesInput = z.infer<typeof getItemBodiesInputSchema>;
