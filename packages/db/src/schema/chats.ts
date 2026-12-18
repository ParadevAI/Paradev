import { sql } from "drizzle-orm";
import {
	type AnyPgColumn,
	boolean,
	check,
	index,
	integer,
	jsonb,
	pgSchema,
	primaryKey,
	text,
	timestamp,
	uniqueIndex,
	uuid,
} from "drizzle-orm/pg-core";

import { organizations, users } from "./auth";
import { files, tasks } from "./schema";

export const chatsSchema = pgSchema("chats");

const createdAt = () =>
	timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const chatsGroupKind = chatsSchema.enum("group_kind", [
	"direct",
	"group",
]);

/** A 1:1 with an agent (`direct`) and a group are both groups; `kind` decides how they behave. */
export const chatsGroups = chatsSchema.table(
	"groups",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		organizationId: uuid("organization_id")
			.notNull()
			.references(() => organizations.id, { onDelete: "cascade" }),
		kind: chatsGroupKind("kind").notNull(),
		title: text("title").notNull(),
		createdBy: uuid("created_by").references(() => users.id, {
			onDelete: "set null",
		}),
		/** When an agent last answered here unasked; the group gets a break from unasked replies after it. */
		jevSpokeAt: timestamp("jev_spoke_at", { withTimezone: true }),
		createdAt: createdAt(),
	},
	(t) => [index("groups_organization_idx").on(t.organizationId)],
);

export const chatsMemberRole = chatsSchema.enum("member_role", [
	"owner",
	"member",
]);

export const chatsGroupMembers = chatsSchema.table(
	"group_members",
	{
		groupId: uuid("group_id")
			.notNull()
			.references(() => chatsGroups.id, { onDelete: "cascade" }),
		userId: uuid("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		role: chatsMemberRole("role").notNull().default("member"),
		joinedAt: timestamp("joined_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(t) => [
		primaryKey({ columns: [t.groupId, t.userId] }),
		index("group_members_user_idx").on(t.userId),
	],
);

export const chatsAgentKind = chatsSchema.enum("agent_kind", [
	"personal",
	"group",
	"custom",
	"added",
]);
export const chatsAgentStatus = chatsSchema.enum("agent_status", [
	"stopped",
	"waking",
	"idle",
	"running",
]);

/**
 * `personal`: the one each person has in an organization; `group`: created
 * with a group and owned by its members; `custom`: one a person made;
 * `added`: one a member added to a group, owned by the group like its own.
 */
export const chatsAgents = chatsSchema.table(
	"agents",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		organizationId: uuid("organization_id")
			.notNull()
			.references(() => organizations.id, { onDelete: "cascade" }),
		kind: chatsAgentKind("kind").notNull(),
		name: text("name").notNull(),
		color: text("color").notNull(),
		description: text("description").notNull().default(""),
		look: text("look"),
		ownerUserId: uuid("owner_user_id").references(() => users.id, {
			onDelete: "cascade",
		}),
		groupId: uuid("group_id").references(() => chatsGroups.id, {
			onDelete: "cascade",
		}),
		status: chatsAgentStatus("status").notNull().default("stopped"),
		/** The directory listing it was made from, and that listing's version then. */
		listingSlug: text("listing_slug"),
		listingVersion: text("listing_version"),
		/** Whether its owner lets it act in Paradev with the owner's access. */
		paradevAccess: boolean("paradev_access").notNull().default(false),
		/** The owner's plugins it may use, by plugin name. */
		plugins: jsonb("plugins").$type<string[]>().notNull().default([]),
		/** The sandbox serving its turns; a new id at every wake. */
		boxId: text("box_id"),
		lastActiveAt: timestamp("last_active_at", { withTimezone: true }),
		createdAt: createdAt(),
	},
	(t) => [
		uniqueIndex("agents_one_personal_per_member_idx")
			.on(t.organizationId, t.ownerUserId)
			.where(sql`${t.kind} = 'personal'`),
		uniqueIndex("agents_one_per_group_idx")
			.on(t.groupId)
			.where(sql`${t.kind} = 'group'`),
		index("agents_owner_idx").on(t.ownerUserId),
		index("agents_organization_idx").on(t.organizationId),
		index("agents_group_idx")
			.on(t.groupId)
			.where(sql`${t.groupId} is not null`),
		check(
			"agents_kind_owner_check",
			sql`(${t.kind} in ('group', 'added') and ${t.groupId} is not null and ${t.ownerUserId} is null) or (${t.kind} not in ('group', 'added') and ${t.groupId} is null and ${t.ownerUserId} is not null)`,
		),
	],
);

/** Which agents may take part in a group: its own and the ones members let in. */
export const chatsGroupAgents = chatsSchema.table(
	"group_agents",
	{
		groupId: uuid("group_id")
			.notNull()
			.references(() => chatsGroups.id, { onDelete: "cascade" }),
		agentId: uuid("agent_id")
			.notNull()
			.references(() => chatsAgents.id, { onDelete: "cascade" }),
		addedBy: uuid("added_by").references(() => users.id, {
			onDelete: "set null",
		}),
		createdAt: createdAt(),
	},
	(t) => [
		primaryKey({ columns: [t.groupId, t.agentId] }),
		index("group_agents_agent_idx").on(t.agentId),
	],
);

export const chatsMessages = chatsSchema.table(
	"messages",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		groupId: uuid("group_id")
			.notNull()
			.references(() => chatsGroups.id, { onDelete: "cascade" }),
		/** The person who wrote it; null for an agent's message and for system notes. */
		authorId: uuid("author_id").references(() => users.id, {
			onDelete: "set null",
		}),
		/** Set when an agent posted it. Neither author set: a system note. */
		authorAgentId: uuid("author_agent_id").references(
			(): AnyPgColumn => chatsAgents.id,
			{ onDelete: "set null" },
		),
		/** Mentions are stored as `<@dev:UUID>` and `<@user:UUID>` tokens. */
		text: text("text").notNull(),
		taskId: uuid("task_id").references(() => tasks.id, {
			onDelete: "set null",
		}),
		questionId: uuid("question_id").references(
			(): AnyPgColumn => chatsQuestions.id,
			{ onDelete: "set null" },
		),
		fileId: uuid("file_id").references(() => files.id, {
			onDelete: "set null",
		}),
		/** Set by the sending device so a retried send does not create a duplicate. */
		clientId: text("client_id"),
		/** The agent turn that posted it. */
		turnId: uuid("turn_id").references((): AnyPgColumn => chatsTurns.id, {
			onDelete: "set null",
		}),
		/** The message this one replies to, in the same group; shown as a quote over it. */
		replyToId: uuid("reply_to_id").references(
			(): AnyPgColumn => chatsMessages.id,
			{ onDelete: "set null" },
		),
		/** The model's tool call that posted it, so a retried step can see the post was made. */
		toolCallId: text("tool_call_id"),
		editedAt: timestamp("edited_at", { withTimezone: true }),
		createdAt: createdAt(),
	},
	(t) => [
		index("messages_group_created_idx").on(t.groupId, t.createdAt),
		index("messages_file_idx").on(t.fileId).where(sql`${t.fileId} is not null`),
		index("messages_turn_idx").on(t.turnId).where(sql`${t.turnId} is not null`),
		index("messages_task_idx").on(t.taskId).where(sql`${t.taskId} is not null`),
		index("messages_author_agent_idx")
			.on(t.authorAgentId)
			.where(sql`${t.authorAgentId} is not null`),
		index("messages_question_idx")
			.on(t.questionId)
			.where(sql`${t.questionId} is not null`),
		index("messages_reply_to_idx")
			.on(t.replyToId)
			.where(sql`${t.replyToId} is not null`),
		uniqueIndex("messages_group_client_idx")
			.on(t.groupId, t.clientId)
			.where(sql`${t.clientId} is not null`),
		uniqueIndex("messages_turn_tool_call_idx")
			.on(t.turnId, t.toolCallId)
			.where(sql`${t.toolCallId} is not null`),
	],
);

export const chatsQuestionKind = chatsSchema.enum("question_kind", [
	"select",
	"confirm",
	"input",
	"form",
]);
export const chatsQuestionStatus = chatsSchema.enum("question_status", [
	"open",
	"answered",
	"cancelled",
	"expired",
]);

export interface ChatsQuestionOption {
	label: string;
	description?: string;
}

export interface ChatsQuestionPart {
	header: string;
	title: string;
	options: ChatsQuestionOption[];
	allowOther: boolean;
	multiSelect: boolean;
}

export interface ChatsQuestionPartAnswer {
	picked: string[];
	typed: string | null;
}

/**
 * An agent's question to its group, asked mid-turn. The turn waits on it
 * about a minute, then lets go (`turnWaiting` false) and ends; an answer after
 * that starts a new turn. `forUserId` may answer (null: any member).
 */
export const chatsQuestions = chatsSchema.table(
	"questions",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		groupId: uuid("group_id")
			.notNull()
			.references(() => chatsGroups.id, { onDelete: "cascade" }),
		agentId: uuid("agent_id").references((): AnyPgColumn => chatsAgents.id, {
			onDelete: "set null",
		}),
		turnId: uuid("turn_id").references((): AnyPgColumn => chatsTurns.id, {
			onDelete: "set null",
		}),
		taskId: uuid("task_id").references(() => tasks.id, {
			onDelete: "set null",
		}),
		kind: chatsQuestionKind("kind").notNull(),
		title: text("title").notNull(),
		body: text("body").notNull().default(""),
		options: jsonb("options")
			.$type<ChatsQuestionOption[]>()
			.notNull()
			.default([]),
		/** A form's questions, answered together. */
		parts: jsonb("parts").$type<ChatsQuestionPart[]>().notNull().default([]),
		allowOther: boolean("allow_other").notNull().default(false),
		placeholder: text("placeholder").notNull().default(""),
		forUserId: uuid("for_user_id").references(() => users.id, {
			onDelete: "set null",
		}),
		status: chatsQuestionStatus("status").notNull().default("open"),
		turnWaiting: boolean("turn_waiting").notNull().default(true),
		answer: text("answer"),
		answers: jsonb("answers").$type<ChatsQuestionPartAnswer[]>(),
		typed: boolean("typed").notNull().default(false),
		answeredBy: uuid("answered_by").references(() => users.id, {
			onDelete: "set null",
		}),
		answeredAt: timestamp("answered_at", { withTimezone: true }),
		expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
		createdAt: createdAt(),
	},
	(t) => [
		index("questions_turn_status_idx").on(t.turnId, t.status),
		index("questions_group_idx").on(t.groupId),
		index("questions_task_idx")
			.on(t.taskId)
			.where(sql`${t.taskId} is not null`),
	],
);

export const chatsTurnStatus = chatsSchema.enum("turn_status", [
	"queued",
	"running",
	"ended",
]);
export const chatsTurnRuntime = chatsSchema.enum("turn_runtime", [
	"box",
	"function",
]);

/** A turn's trace: its ACP updates from the sandbox, kept as JSON, and the model it ran on. */
export interface ChatsTurnTrace {
	model: string | null;
	updates: Record<string, unknown>[];
	truncated?: boolean;
}

/**
 * One run of an agent. The row is both the lock and the cancel flag: one turn
 * runs per agent at a time, and a newer message in the same group supersedes
 * the agent's message turn there. Exactly one of `messageId`, `prompt`,
 * `taskId` and `parentTurnId` says what started it.
 */
export const chatsTurns = chatsSchema.table(
	"turns",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		agentId: uuid("agent_id")
			.notNull()
			.references(() => chatsAgents.id, { onDelete: "cascade" }),
		groupId: uuid("group_id")
			.notNull()
			.references(() => chatsGroups.id, { onDelete: "cascade" }),
		messageId: uuid("message_id").references(
			(): AnyPgColumn => chatsMessages.id,
			{ onDelete: "set null" },
		),
		prompt: text("prompt"),
		/** The person the turn acts for. */
		userId: uuid("user_id").references(() => users.id, {
			onDelete: "set null",
		}),
		/** Set for one agent asking another. */
		parentTurnId: uuid("parent_turn_id"),
		taskId: uuid("task_id").references(() => tasks.id, {
			onDelete: "set null",
		}),
		/** Set for a turn in a trigger's own session. */
		triggerId: uuid("trigger_id").references(
			(): AnyPgColumn => chatsTriggers.id,
			{ onDelete: "set null" },
		),
		status: chatsTurnStatus("status").notNull().default("queued"),
		/** Set once when the turn is queued; a retried step reads it, so a turn never changes runtime. */
		runtime: chatsTurnRuntime("runtime").notNull().default("box"),
		steps: integer("steps").notNull().default(0),
		superseded: boolean("superseded").notNull().default(false),
		boxId: text("box_id"),
		answer: text("answer"),
		error: text("error"),
		trace: jsonb("trace").$type<ChatsTurnTrace>(),
		startedAt: timestamp("started_at", { withTimezone: true }),
		settledAt: timestamp("settled_at", { withTimezone: true }),
		endedAt: timestamp("ended_at", { withTimezone: true }),
		createdAt: createdAt(),
	},
	(t) => [
		index("turns_agent_status_idx").on(t.agentId, t.status),
		index("turns_agent_group_created_idx").on(
			t.agentId,
			t.groupId,
			t.createdAt,
		),
		index("turns_task_idx").on(t.taskId).where(sql`${t.taskId} is not null`),
		index("turns_group_idx").on(t.groupId),
		index("turns_parent_idx")
			.on(t.parentTurnId)
			.where(sql`${t.parentTurnId} is not null`),
		index("turns_message_idx")
			.on(t.messageId)
			.where(sql`${t.messageId} is not null`),
		index("turns_trigger_status_idx")
			.on(t.triggerId, t.status)
			.where(sql`${t.triggerId} is not null`),
	],
);

/** How far a person has read a group. A read only moves forward. */
export const chatsReads = chatsSchema.table(
	"reads",
	{
		userId: uuid("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		groupId: uuid("group_id")
			.notNull()
			.references(() => chatsGroups.id, { onDelete: "cascade" }),
		// No foreign key: a read holds by its time once its message is deleted.
		lastReadMessageId: uuid("last_read_message_id").notNull(),
		lastReadMessageAt: timestamp("last_read_message_at", {
			withTimezone: true,
		}).notNull(),
		lastReadAt: timestamp("last_read_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(t) => [
		primaryKey({ columns: [t.userId, t.groupId] }),
		index("reads_group_idx").on(t.groupId),
	],
);

/** How far an agent has seen a group, so its next prompt marks what is new. */
export const chatsAgentReads = chatsSchema.table(
	"agent_reads",
	{
		agentId: uuid("agent_id")
			.notNull()
			.references(() => chatsAgents.id, { onDelete: "cascade" }),
		groupId: uuid("group_id")
			.notNull()
			.references(() => chatsGroups.id, { onDelete: "cascade" }),
		lastReadMessageId: uuid("last_read_message_id").notNull(),
		lastReadMessageAt: timestamp("last_read_message_at", {
			withTimezone: true,
		}).notNull(),
		lastReadAt: timestamp("last_read_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(t) => [
		primaryKey({ columns: [t.agentId, t.groupId] }),
		index("agent_reads_group_idx").on(t.groupId),
	],
);

export interface ChatsBriefTopic {
	topic: string;
	line: string;
	needsYou: boolean;
}

/** An agent's one-line-per-topic summary of a group. */
export const chatsBriefs = chatsSchema.table(
	"briefs",
	{
		groupId: uuid("group_id")
			.notNull()
			.references(() => chatsGroups.id, { onDelete: "cascade" }),
		agentId: uuid("agent_id")
			.notNull()
			.references(() => chatsAgents.id, { onDelete: "cascade" }),
		topics: jsonb("topics").$type<ChatsBriefTopic[]>().notNull().default([]),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(t) => [primaryKey({ columns: [t.groupId, t.agentId] })],
);

/** Model tokens spent through the proxy, per call, charged to a person: the agent's owner, else who started the turn. */
export const chatsModelUsage = chatsSchema.table(
	"model_usage",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		organizationId: uuid("organization_id")
			.notNull()
			.references(() => organizations.id, { onDelete: "cascade" }),
		userId: uuid("user_id").references(() => users.id, {
			onDelete: "set null",
		}),
		agentId: uuid("agent_id").references(() => chatsAgents.id, {
			onDelete: "set null",
		}),
		model: text("model").notNull(),
		/** All the input, cached included. */
		inputTokens: integer("input_tokens").notNull(),
		outputTokens: integer("output_tokens").notNull(),
		cacheReadTokens: integer("cache_read_tokens").notNull().default(0),
		cacheWriteTokens: integer("cache_write_tokens").notNull().default(0),
		createdAt: createdAt(),
	},
	(t) => [
		index("model_usage_organization_created_idx").on(
			t.organizationId,
			t.createdAt,
		),
		index("model_usage_user_created_idx").on(t.userId, t.createdAt),
	],
);

/** Each call an agent made with its owner's access, and who asked for the turn. */
export const chatsAppCalls = chatsSchema.table(
	"app_calls",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		organizationId: uuid("organization_id")
			.notNull()
			.references(() => organizations.id, { onDelete: "cascade" }),
		agentId: uuid("agent_id").references(() => chatsAgents.id, {
			onDelete: "set null",
		}),
		ownerUserId: uuid("owner_user_id").references(() => users.id, {
			onDelete: "set null",
		}),
		askedByUserId: uuid("asked_by_user_id").references(() => users.id, {
			onDelete: "set null",
		}),
		groupId: uuid("group_id").references(() => chatsGroups.id, {
			onDelete: "set null",
		}),
		app: text("app").notNull(),
		tool: text("tool").notNull(),
		ok: boolean("ok").notNull(),
		/** The workspace the call created, for showing which Dev made it. */
		workspaceId: text("workspace_id"),
		createdAt: createdAt(),
	},
	(t) => [
		index("app_calls_owner_workspace_idx")
			.on(t.ownerUserId, t.workspaceId)
			.where(sql`${t.workspaceId} is not null`),
		index("app_calls_owner_created_idx").on(t.ownerUserId, t.createdAt),
		index("app_calls_agent_created_idx").on(t.agentId, t.createdAt),
	],
);

/**
 * Files a new agent starts with, from its listing: written into its folder
 * at its first wake, then deleted here, so they are the agent's own after.
 */
export const chatsAgentSeedFiles = chatsSchema.table(
	"agent_seed_files",
	{
		agentId: uuid("agent_id")
			.notNull()
			.references(() => chatsAgents.id, { onDelete: "cascade" }),
		path: text("path").notNull(),
		content: text("content").notNull(),
		createdAt: createdAt(),
	},
	(t) => [primaryKey({ columns: [t.agentId, t.path] })],
);

/** A repeating chat task: each occurrence is a task of its own, made when its time comes. */
export const chatsTaskSeries = chatsSchema.table(
	"task_series",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		groupId: uuid("group_id")
			.notNull()
			.references(() => chatsGroups.id, { onDelete: "cascade" }),
		title: text("title").notNull(),
		description: text("description").notNull().default(""),
		assigneeUserId: uuid("assignee_user_id").references(() => users.id, {
			onDelete: "set null",
		}),
		assigneeAgentId: uuid("assignee_agent_id").references(
			() => chatsAgents.id,
			{ onDelete: "cascade" },
		),
		rrule: text("rrule").notNull(),
		timezone: text("timezone").notNull(),
		dtstart: timestamp("dtstart", { withTimezone: true }).notNull(),
		/** Raised by every change to the schedule, so a run armed for an older one does nothing. */
		version: integer("version").notNull().default(0),
		/** Null once the rule has run out. */
		nextAt: timestamp("next_at", { withTimezone: true }),
		createdBy: uuid("created_by").references(() => users.id, {
			onDelete: "set null",
		}),
		createdByAgentId: uuid("created_by_agent_id").references(
			() => chatsAgents.id,
			{ onDelete: "set null" },
		),
		createdAt: createdAt(),
	},
	(t) => [index("task_series_group_idx").on(t.groupId)],
);

/**
 * What a task has only because it lives in a chat: the chat, an agent as
 * assignee, a time to run or remind at, and its series. The task itself is a
 * row of `tasks`, so it shows wherever tasks do.
 */
export const chatsTasks = chatsSchema.table(
	"tasks",
	{
		taskId: uuid("task_id")
			.primaryKey()
			.references(() => tasks.id, { onDelete: "cascade" }),
		groupId: uuid("group_id")
			.notNull()
			.references(() => chatsGroups.id, { onDelete: "cascade" }),
		/** Set in place of the task's own assignee, never with it. */
		assigneeAgentId: uuid("assignee_agent_id").references(
			() => chatsAgents.id,
			{ onDelete: "set null" },
		),
		createdByAgentId: uuid("created_by_agent_id").references(
			() => chatsAgents.id,
			{ onDelete: "set null" },
		),
		scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
		remind: boolean("remind").notNull().default(false),
		/** Raised by every change to when or who, so a run armed for an older one does nothing. */
		scheduleVersion: integer("schedule_version").notNull().default(0),
		/** The schedule version whose time was handled, so one time is handled once. */
		armedVersion: integer("armed_version"),
		/** Set while something handles the time, so a second does not, and one that died is taken over. */
		armingAt: timestamp("arming_at", { withTimezone: true }),
		seriesId: uuid("series_id").references(() => chatsTaskSeries.id, {
			onDelete: "set null",
		}),
		occurrenceAt: timestamp("occurrence_at", { withTimezone: true }),
		createdAt: createdAt(),
	},
	(t) => [
		index("tasks_group_idx").on(t.groupId),
		index("tasks_assignee_agent_idx")
			.on(t.assigneeAgentId)
			.where(sql`${t.assigneeAgentId} is not null`),
		uniqueIndex("tasks_series_occurrence_idx")
			.on(t.seriesId, t.occurrenceAt)
			.where(sql`${t.seriesId} is not null`),
	],
);

export const chatsTaskNoteKind = chatsSchema.enum("task_note_kind", [
	"created",
	"assigned",
	"scheduled",
	"started",
	"progress",
	"comment",
	"status",
	"done",
	"reopened",
	"reminded",
	"edited",
	"failed",
]);

/** A chat task's timeline: comments, an agent's progress notes, and what happened to it. Neither actor set: the system did it. */
export const chatsTaskNotes = chatsSchema.table(
	"task_notes",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		taskId: uuid("task_id")
			.notNull()
			.references(() => tasks.id, { onDelete: "cascade" }),
		kind: chatsTaskNoteKind("kind").notNull(),
		text: text("text").notNull().default(""),
		userId: uuid("user_id").references(() => users.id, {
			onDelete: "set null",
		}),
		agentId: uuid("agent_id").references(() => chatsAgents.id, {
			onDelete: "set null",
		}),
		createdAt: createdAt(),
	},
	(t) => [index("task_notes_task_created_idx").on(t.taskId, t.createdAt)],
);

export const chatsJobKind = chatsSchema.enum("job_kind", [
	"shell",
	"monitor",
	"helper",
]);
export const chatsJobStatus = chatsSchema.enum("job_status", [
	"running",
	"exited",
	"lost",
	"killed",
]);

/** A background process in an agent's box. The id is its exec/v1 process id, unique only within the box. */
export const chatsJobs = chatsSchema.table(
	"jobs",
	{
		id: text("id").notNull(),
		agentId: uuid("agent_id")
			.notNull()
			.references(() => chatsAgents.id, { onDelete: "cascade" }),
		groupId: uuid("group_id")
			.notNull()
			.references(() => chatsGroups.id, { onDelete: "cascade" }),
		turnId: uuid("turn_id").references(() => chatsTurns.id, {
			onDelete: "set null",
		}),
		kind: chatsJobKind("kind").notNull(),
		status: chatsJobStatus("status").notNull().default("running"),
		exitCode: integer("exit_code"),
		/** The output line pattern that sends a `process/matched` event. */
		notifyPattern: text("notify_pattern"),
		startedAt: timestamp("started_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
		endedAt: timestamp("ended_at", { withTimezone: true }),
		/** When a helper's run took the job; a helper job that stays running without it lost its run. */
		claimedAt: timestamp("claimed_at", { withTimezone: true }),
		/** The helper run that owns the job now; an older run of the same helper finds it gone. */
		runId: uuid("run_id"),
		/** The session that started it: its notices go to that session's chat. */
		sessionId: uuid("session_id").references(
			(): AnyPgColumn => chatsSessions.id,
			{ onDelete: "cascade" },
		),
		/** The few words the Dev gave it, for its notices and `list_agents`. */
		description: text("description"),
		/** A helper's type: researcher, planner, writer or reviewer. */
		agentType: text("agent_type"),
		/** False while a helper works for the turn that waits for it; its end then goes to that turn, not to a notice. */
		background: boolean("background").notNull().default(true),
		/** The turn whose next step takes this helper's result. */
		waitingTurnId: uuid("waiting_turn_id").references(() => chatsTurns.id, {
			onDelete: "set null",
		}),
		/** A helper's last message, or why it failed. */
		result: text("result"),
		/** A helper run's model calls. */
		steps: integer("steps"),
		/** How long it may run. */
		lifeMs: integer("life_ms"),
		/** Why the API stopped it: `limit` (its time ran out) or `flooded` (a monitor sent too many notices). */
		stopReason: text("stop_reason"),
		/** A monitor's notices in the hour from `noticesSince`. */
		notices: integer("notices").notNull().default(0),
		noticesSince: timestamp("notices_since", { withTimezone: true }),
	},
	(t) => [
		primaryKey({ columns: [t.agentId, t.id] }),
		index("jobs_agent_running_idx")
			.on(t.agentId)
			.where(sql`${t.status} = 'running'`),
		index("jobs_group_idx").on(t.groupId),
		index("jobs_turn_idx").on(t.turnId).where(sql`${t.turnId} is not null`),
		index("jobs_waiting_turn_idx")
			.on(t.waitingTurnId)
			.where(sql`${t.waitingTurnId} is not null`),
		index("jobs_session_idx")
			.on(t.sessionId)
			.where(sql`${t.sessionId} is not null`),
	],
);

/** A message the Dev sent a helper while it worked, read before its next model request. */
export const chatsHelperMessages = chatsSchema.table(
	"helper_messages",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		sessionId: uuid("session_id")
			.notNull()
			.references((): AnyPgColumn => chatsSessions.id, {
				onDelete: "cascade",
			}),
		text: text("text").notNull(),
		createdAt: createdAt(),
		readAt: timestamp("read_at", { withTimezone: true }),
	},
	(t) => [index("helper_messages_session_idx").on(t.sessionId, t.createdAt)],
);

/**
 * An agent's session in a group; its id keys the session log. One chat session
 * is open per agent and group: a rollover archives it and opens the next
 * generation. A helper's session names the session that started it.
 */
export const chatsSessions = chatsSchema.table(
	"sessions",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		agentId: uuid("agent_id")
			.notNull()
			.references(() => chatsAgents.id, { onDelete: "cascade" }),
		groupId: uuid("group_id")
			.notNull()
			.references(() => chatsGroups.id, { onDelete: "cascade" }),
		/** Set for a trigger's own session; null for the chat's session. */
		triggerId: uuid("trigger_id").references(
			(): AnyPgColumn => chatsTriggers.id,
			{ onDelete: "cascade" },
		),
		generation: integer("generation").notNull().default(0),
		/** The note the archived generation left for the next one. */
		handover: text("handover"),
		parentSessionId: uuid("parent_session_id").references(
			(): AnyPgColumn => chatsSessions.id,
			{ onDelete: "cascade" },
		),
		/** A helper's short name, given by the agent that started it. */
		name: text("name"),
		createdAt: createdAt(),
		archivedAt: timestamp("archived_at", { withTimezone: true }),
	},
	(t) => [
		uniqueIndex("sessions_one_open_idx")
			.on(t.agentId, t.groupId)
			.where(
				sql`${t.triggerId} is null and ${t.parentSessionId} is null and ${t.archivedAt} is null`,
			),
		uniqueIndex("sessions_trigger_open_idx")
			.on(t.triggerId)
			.where(sql`${t.triggerId} is not null and ${t.archivedAt} is null`),
		uniqueIndex("sessions_agent_group_generation_idx")
			.on(t.agentId, t.groupId, t.generation)
			.where(sql`${t.triggerId} is null and ${t.parentSessionId} is null`),
		uniqueIndex("sessions_trigger_generation_idx")
			.on(t.triggerId, t.generation)
			.where(sql`${t.triggerId} is not null`),
		index("sessions_group_idx").on(t.groupId),
		index("sessions_agent_idx").on(t.agentId),
		index("sessions_parent_idx")
			.on(t.parentSessionId)
			.where(sql`${t.parentSessionId} is not null`),
		// A helper's job id is its session's id as text: the helper joins match on this.
		index("sessions_id_text_idx").on(sql`(${t.id}::text)`),
	],
);

export const chatsTriggerKind = chatsSchema.enum("trigger_kind", [
	"task_comments",
]);
export const chatsTriggerEventStatus = chatsSchema.enum(
	"trigger_event_status",
	["pending", "handled", "dropped", "capped"],
);
export const chatsTriggerEventAction = chatsSchema.enum(
	"trigger_event_action",
	["told", "acted", "skipped"],
);

/**
 * What an agent listens to in a group. Its events run in turns of its own
 * session. A built-in kind has one trigger per agent and group.
 */
export const chatsTriggers = chatsSchema.table(
	"triggers",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		agentId: uuid("agent_id")
			.notNull()
			.references(() => chatsAgents.id, { onDelete: "cascade" }),
		groupId: uuid("group_id")
			.notNull()
			.references(() => chatsGroups.id, { onDelete: "cascade" }),
		kind: chatsTriggerKind("kind").notNull(),
		/** The agent's owner for a personal agent; null for a group's agent. */
		userId: uuid("user_id").references(() => users.id, {
			onDelete: "set null",
		}),
		title: text("title").notNull(),
		instructions: text("instructions").notNull().default(""),
		paused: boolean("paused").notNull().default(false),
		/** When the one late retry after a turn that never ran a step is due. */
		retryAt: timestamp("retry_at", { withTimezone: true }),
		createdAt: createdAt(),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(t) => [
		uniqueIndex("triggers_agent_group_kind_idx").on(
			t.agentId,
			t.groupId,
			t.kind,
		),
		index("triggers_group_idx").on(t.groupId),
		index("triggers_user_idx").on(t.userId).where(sql`${t.userId} is not null`),
	],
);

/** One turn's events. The id is the turn's id. */
export const chatsTriggerBatches = chatsSchema.table(
	"trigger_batches",
	{
		id: uuid("id")
			.primaryKey()
			.references(() => chatsTurns.id, { onDelete: "cascade" }),
		groupId: uuid("group_id")
			.notNull()
			.references(() => chatsGroups.id, { onDelete: "cascade" }),
		triggerId: uuid("trigger_id").references(() => chatsTriggers.id, {
			onDelete: "set null",
		}),
		count: integer("count").notNull(),
		outcome: text("outcome"),
		/** When the model got the events: a turn that fails after this does not give them back. */
		handedAt: timestamp("handed_at", { withTimezone: true }),
		finishedAt: timestamp("finished_at", { withTimezone: true }),
		createdAt: createdAt(),
	},
	(t) => [
		index("trigger_batches_group_created_idx").on(t.groupId, t.createdAt),
		index("trigger_batches_trigger_idx").on(t.triggerId),
	],
);

export const chatsTriggerEvents = chatsSchema.table(
	"trigger_events",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		triggerId: uuid("trigger_id")
			.notNull()
			.references(() => chatsTriggers.id, { onDelete: "cascade" }),
		agentId: uuid("agent_id")
			.notNull()
			.references(() => chatsAgents.id, { onDelete: "cascade" }),
		/** Unique per trigger, so a repeat delivery is stored once. */
		deliveryId: text("delivery_id").notNull(),
		/** The task the event is about, if any. */
		taskId: uuid("task_id").references(() => tasks.id, {
			onDelete: "set null",
		}),
		title: text("title").notNull(),
		subtitle: text("subtitle"),
		url: text("url"),
		payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
		status: chatsTriggerEventStatus("status").notNull().default("pending"),
		action: chatsTriggerEventAction("action"),
		note: text("note"),
		batchId: uuid("batch_id").references(() => chatsTriggerBatches.id, {
			onDelete: "set null",
		}),
		/** Who caused it; the turn acts for them when the trigger has no person. */
		byUserId: uuid("by_user_id").references(() => users.id, {
			onDelete: "set null",
		}),
		receivedAt: timestamp("received_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(t) => [
		uniqueIndex("trigger_events_delivery_idx").on(t.triggerId, t.deliveryId),
		index("trigger_events_trigger_status_idx").on(
			t.triggerId,
			t.status,
			t.receivedAt,
		),
		index("trigger_events_trigger_received_idx").on(
			t.triggerId,
			t.receivedAt,
			t.id,
		),
		index("trigger_events_agent_received_idx").on(t.agentId, t.receivedAt),
		index("trigger_events_batch_idx")
			.on(t.batchId)
			.where(sql`${t.batchId} is not null`),
		index("trigger_events_task_idx")
			.on(t.taskId)
			.where(sql`${t.taskId} is not null`),
		index("trigger_events_by_user_idx")
			.on(t.byUserId)
			.where(sql`${t.byUserId} is not null`),
	],
);
