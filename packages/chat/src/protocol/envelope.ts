import { z } from "zod";
import { cursorSchema } from "./cursor";
import { itemSchema, subagentStatusSchema } from "./items";

export const sessionStatusSchema = z.enum([
	"starting",
	"running",
	"awaiting_input",
	"idle",
	"not_loaded",
	"offline",
	"dead",
]);
export type SessionStatus = z.infer<typeof sessionStatusSchema>;

const selectOptionSchema = z.looseObject({
	id: z.string().min(1),
	label: z.string(),
});

export const sessionConfigOptionSchema = z.looseObject({
	id: z.string().min(1),
	label: z.string(),
	category: z.string().optional(),
	currentValue: z.string().optional(),
	options: z.array(
		z.looseObject({
			id: z.string().min(1),
			label: z.string(),
			description: z.string().optional(),
		}),
	),
});
export type SessionConfigOption = z.infer<typeof sessionConfigOptionSchema>;

/** A command the agent offers for this session, for the composer's `/` menu. */
export const availableCommandSchema = z.looseObject({
	name: z.string().min(1),
	description: z.string().optional(),
	hint: z.string().optional(),
	category: z.enum(["native", "mcp"]).optional(),
});
export type AvailableCommand = z.infer<typeof availableCommandSchema>;

export const backgroundTaskKindSchema = z.enum(["process", "subagent"]);
export type BackgroundTaskKind = z.infer<typeof backgroundTaskKindSchema>;

export const backgroundTaskSchema = z.looseObject({
	id: z.string().min(1),
	kind: backgroundTaskKindSchema,
	name: z.string(),
	detail: z.string().optional(),
	parentId: z.string().min(1).optional(),
	canStop: z.boolean(),
	canSteer: z.boolean().optional(),
	canBackground: z.boolean().optional(),
	subagentStatus: subagentStatusSchema.optional().catch(undefined),
	startedAtMs: z.number(),
});
export type BackgroundTask = z.infer<typeof backgroundTaskSchema>;

/**
 * The agent's provider refused the last turn for the account's usage, and
 * the queue waits until someone resumes it. `resetsAtMs` is when the
 * provider said the window reopens, when it said; `resumeAtReset` is the
 * host's promise to continue the session then on its own.
 */
export const usageLimitSchema = z.looseObject({
	hitAtMs: z.number(),
	resetsAtMs: z.number().optional(),
	resumeAtReset: z.boolean().optional(),
	/** When an armed resume will send: the reset plus the host's grace. */
	resumesAtMs: z.number().optional(),
	/** The provider's name for the window that closed, e.g. `five_hour`. */
	window: z.string().optional(),
	/** The model the refused request was for, as the provider names it. */
	model: z.string().optional(),
});
export type UsageLimit = z.infer<typeof usageLimitSchema>;

export const goalActionSchema = z.enum(["pause", "resume", "clear"]);
export type GoalAction = z.infer<typeof goalActionSchema>;

export const sessionGoalSchema = z.looseObject({
	objective: z.string().min(1),
	status: z.enum(["active", "paused", "blocked", "limited", "complete"]),
	actions: z.array(goalActionSchema),
});
export type SessionGoal = z.infer<typeof sessionGoalSchema>;

/** A chat to ask about another one. `modeId` is the ask-only mode it starts in, also when it starts over; the user can leave it. */
export const sideChatSchema = z.object({
	modeId: z.string().min(1),
	title: z.string().optional(),
	/** How many of its first prompts are copied from the main chat. Absent when nothing was copied. */
	copiedPrompts: z.number().int().positive().optional(),
});
export type SideChat = z.infer<typeof sideChatSchema>;

export const sessionStateSchema = z.looseObject({
	status: sessionStatusSchema,
	harness: z.string().min(1),
	title: z.string().optional(),
	modeId: z.string().optional(),
	modelId: z.string().optional(),
	availableModes: z.array(selectOptionSchema).optional(),
	availableModels: z.array(selectOptionSchema).optional(),
	availableCommands: z.array(availableCommandSchema).optional(),
	configOptions: z.array(sessionConfigOptionSchema).optional(),
	/**
	 * The agent-side session this chat is bound to. It is not always the id the
	 * caller asked to resume: a load that finds no transcript falls back to a new
	 * session, and the caller has to know which one it ended up on.
	 */
	harnessSessionId: z.string().optional(),
	queuePaused: z.boolean().optional(),
	queueControls: z.boolean().optional(),
	usageLimit: usageLimitSchema.optional(),
	/** The queue paused for a usage limit, which stays the reason after its notice is dismissed. */
	queuePausedByLimit: z.boolean().optional(),
	/** The queue was waiting when Paradev closed, and stays paused until someone resumes it. */
	queuePausedByShutdown: z.boolean().optional(),
	queuePausedByRecovery: z.boolean().optional(),
	backgroundTasks: z.array(backgroundTaskSchema).optional(),
	awaitingBackground: z.boolean().optional(),
	/** Keep open requests recoverable by the journal even when the turn is finished. */
	awaitingOptionalInput: z.boolean().optional(),
	goal: sessionGoalSchema.optional().catch(undefined),
	sideChat: sideChatSchema.optional().catch(undefined),
});
export type SessionState = z.infer<typeof sessionStateSchema>;

export function sessionActivityStatus(session: SessionState): SessionStatus {
	return session.status === "awaiting_input" && session.awaitingOptionalInput
		? "idle"
		: session.status;
}

export const TURN_FAILURE_KINDS = [
	"crashed",
	"timeout",
	"auth",
	"network",
	"model_unavailable",
	"context_too_long",
	"refused",
	"usage_limit",
	"session_lost",
	"host_stopped",
	"unknown",
] as const;
export const turnFailureKindSchema = z.enum(TURN_FAILURE_KINDS);
export type TurnFailureKind = z.infer<typeof turnFailureKindSchema>;

export const turnErrorSchema = z.looseObject({
	/** The agent's own words for the failure. */
	message: z.string(),
	kind: turnFailureKindSchema.optional().catch(undefined),
	/** What the agent printed to stderr while the turn ran. */
	detail: z.string().optional(),
	/** The terminal command that signs this agent in again, for an `auth` failure. */
	loginCommand: z.string().optional(),
});
export type TurnError = z.infer<typeof turnErrorSchema>;

const USAGE_LIMIT_MESSAGE =
	/(?:usage|spend|spending|monthly|weekly|daily) limits? (?:reached|exceeded)|(?:reached|hit) your (?:[\w'-]+ ){0,4}(?:usage|spend|spending) limits?|hit your (?:usage )?limit|(?:quota|credits?) (?:exceeded|exhausted|depleted)|exceeded your current quota|insufficient[_ ](?:quota|credits)|usage credits (?:are |is )?required|(?:have|has) used (?:your|its) (?:monthly (?:budget|limit)|\$\d)|is out of credits|credits? balance is too low|hit your spend cap|reached (?:its|the) spend limit|reached the usage limit your|(?:today's|daily|weekly|monthly) usage limit (?:for [\w ]+ )?is reached|exhausted your (?:daily|weekly|monthly) quota/i;

/** Gemini words a per-minute 429 as "exceeded your current quota" and links its rate-limit docs. */
const RATE_LIMIT_MESSAGE = /rate[-_ ]?limit/i;

/** Providers word a usage or spend refusal many ways; adapters often see only that text. */
export function isUsageLimitMessage(message: string): boolean {
	return USAGE_LIMIT_MESSAGE.test(message) && !RATE_LIMIT_MESSAGE.test(message);
}

export const turnSchema = z.looseObject({
	id: z.string().min(1),
	status: z.enum(["running", "completed", "failed", "interrupted"]),
	error: turnErrorSchema.optional(),
	usage: z
		.looseObject({
			inputTokens: z.number().nonnegative(),
			cachedInputTokens: z.number().nonnegative(),
			outputTokens: z.number().nonnegative(),
			contextUsed: z.number().nonnegative().optional(),
			contextSize: z.number().nonnegative().optional(),
			costUsd: z.number().nonnegative().optional(),
		})
		.optional(),
	/**
	 * The agent's latest report on the whole session while this turn ran: how
	 * full the context window is, and its running cost total, not this turn's.
	 */
	sessionUsage: z
		.looseObject({
			contextUsed: z.number().nonnegative(),
			contextSize: z.number().positive(),
			costUsd: z.number().nonnegative().optional(),
		})
		.optional()
		.catch(undefined),
	startedAtMs: z.number(),
	completedAtMs: z.number().optional(),
});
export type Turn = z.infer<typeof turnSchema>;
export type Usage = NonNullable<Turn["usage"]>;
export type SessionUsage = NonNullable<Turn["sessionUsage"]>;

export const durableEventSchema = z.discriminatedUnion("type", [
	z.looseObject({
		type: z.literal("item"),
		item: itemSchema,
		turnId: z.string().min(1),
	}),
	z.looseObject({ type: z.literal("turn"), turn: turnSchema }),
	z.looseObject({ type: z.literal("session"), session: sessionStateSchema }),
]);
export type DurableEvent = z.infer<typeof durableEventSchema>;

export const deltaChannelSchema = z.enum([
	"text",
	"tool_input",
	"terminal",
	"background",
]);
export type DeltaChannel = z.infer<typeof deltaChannelSchema>;

export const deltaSchema = z.discriminatedUnion("type", [
	z.looseObject({
		type: z.literal("text"),
		itemId: z.string().min(1),
		append: z.string(),
		parentItemId: z.string().min(1).optional(),
	}),
	z.looseObject({
		type: z.literal("tool_input"),
		itemId: z.string().min(1),
		append: z.string(),
	}),
	z.looseObject({
		type: z.literal("terminal"),
		itemId: z.string().min(1),
		append: z.string(),
	}),
	z.looseObject({
		type: z.literal("background"),
		itemId: z.string().min(1),
		append: z.string(),
	}),
]);
export type Delta = z.infer<typeof deltaSchema>;

export const RESET_REASONS = [
	"invalid_cursor",
	"epoch_changed",
	"journal_missing",
	"session_not_found",
] as const;

export const resetSchema = z.looseObject({
	reason: z.string().min(1),
});
export type Reset = z.infer<typeof resetSchema>;

const envelopeBaseFields = {
	v: z.literal(1),
	sessionId: z.string().min(1),
	ts: z.number(),
};

export const envelopeSchema = z.union([
	z.looseObject({
		...envelopeBaseFields,
		cursor: cursorSchema,
		event: durableEventSchema,
	}),
	z.looseObject({ ...envelopeBaseFields, delta: deltaSchema }),
	z.looseObject({ ...envelopeBaseFields, reset: resetSchema }),
]);
export type Envelope = z.infer<typeof envelopeSchema>;

export type DurableEnvelope = Extract<Envelope, { event: DurableEvent }>;
export type DeltaEnvelope = Extract<Envelope, { delta: Delta }>;
export type ResetEnvelope = Extract<Envelope, { reset: Reset }>;

export function isDurableEnvelope(
	envelope: Envelope,
): envelope is DurableEnvelope {
	return "event" in envelope;
}

export function isDeltaEnvelope(envelope: Envelope): envelope is DeltaEnvelope {
	return "delta" in envelope;
}

export function isResetEnvelope(envelope: Envelope): envelope is ResetEnvelope {
	return "reset" in envelope;
}
