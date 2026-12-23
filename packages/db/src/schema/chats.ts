import { sql } from "drizzle-orm";
import {
	type AnyPgColumn,
	boolean,
	check,
	foreignKey,
	index,
	integer,
	jsonb,
	pgSchema,
	primaryKey,
	text,
	timestamp,
	unique,
	uniqueIndex,
	uuid,
} from "drizzle-orm/pg-core";

import { organizations, users } from "./auth";
import { automations, files, tasks } from "./schema";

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
		/** Until when one server wakes or creates its box; null when none does. */
		boxWakeUntil: timestamp("box_wake_until", { withTimezone: true }),
		/** When the run that waits to stop its idle box wakes next; null when no run waits. */
		idleStopAt: timestamp("idle_stop_at", { withTimezone: true }),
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

/**
 * The apps members turned on for a group's Dev: it acts there with that
 * member's own access. One member for each app and Dev.
 */
export const chatsAgentPlugins = chatsSchema.table(
	"agent_plugins",
	{
		agentId: uuid("agent_id").notNull(),
		/** `paradev`, or the name of one of the member's plugins. */
		app: text("app").notNull(),
		/** The Dev's group. */
		groupId: uuid("group_id").notNull(),
		userId: uuid("user_id").notNull(),
		/** The member's `connections` that they agreed to: one they connect later is not among them. */
		connectionIds: uuid("connection_ids").array().notNull(),
		createdAt: createdAt(),
	},
	(t) => [
		primaryKey({ columns: [t.agentId, t.app] }),
		// A member who leaves the group takes their access with them. First, because making a group locks members, then agents.
		foreignKey({
			name: "agent_plugins_member_fk",
			columns: [t.groupId, t.userId],
			foreignColumns: [chatsGroupMembers.groupId, chatsGroupMembers.userId],
		}).onDelete("cascade"),
		foreignKey({
			name: "agent_plugins_agent_fk",
			columns: [t.agentId],
			foreignColumns: [chatsAgents.id],
		}).onDelete("cascade"),
		index("agent_plugins_member_idx").on(t.groupId, t.userId),
		index("agent_plugins_user_idx").on(t.userId),
	],
);

export const chatsEventStatus = chatsSchema.enum("event_status", [
	"told",
	"did",
	"skipped",
	"failed",
]);

/** What people see about an automation's event that came to a Dev. `source` is the provider, or "schedule". */
export interface ChatsMessageEvent {
	automationId: string;
	automationName: string;
	source: string;
	title: string;
	url: string | null;
	at: string;
}

/** What a Dev did to one of its automations, as its card shows it: the automation as it was then. */
export interface ChatsAutomationChange {
	automationId: string;
	name: string;
	action: "created" | "changed" | "paused" | "resumed" | "deleted";
	triggers: { kind: string; config: Record<string, unknown> }[];
	/** Names of the ids in the triggers. */
	labels: Record<string, string>;
}

/**
 * A conversation beside a chat's main one. A task has one, a trigger has one
 * for each thing its events are about, and one that somebody started has
 * neither.
 */
export const chatsThreads = chatsSchema.table(
	"threads",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		groupId: uuid("group_id")
			.notNull()
			.references(() => chatsGroups.id, { onDelete: "cascade" }),
		taskId: uuid("task_id"),
		/** The trigger whose event opened it; null once that trigger is deleted. */
		automationId: uuid("automation_id").references(
			(): AnyPgColumn => automations.id,
			{ onDelete: "set null" },
		),
		/** The event that opened it, by its automation run. */
		// No foreign key: it would lock automation_runs after automations (a deadlock against run inserts), and the thread outlives a deleted run.
		automationRunId: uuid("automation_run_id"),
		/** What its events are about, as `automation_runs` names it: a pull request, an issue. Null when each event stands alone. */
		resourceKey: text("resource_key"),
		/** The agent that answers here without a mention. A task's thread has none: the task's assignee answers. */
		agentId: uuid("agent_id").references((): AnyPgColumn => chatsAgents.id, {
			onDelete: "set null",
		}),
		/** Null for a task's thread, which goes by the task's title. */
		title: text("title"),
		createdBy: uuid("created_by").references(() => users.id, {
			onDelete: "set null",
		}),
		createdByAgentId: uuid("created_by_agent_id").references(
			(): AnyPgColumn => chatsAgents.id,
			{ onDelete: "set null" },
		),
		lastActiveAt: timestamp("last_active_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
		createdAt: createdAt(),
	},
	(t) => [
		// For the keys of the tables that name a thread: what is in a thread is in the thread's chat.
		unique("threads_id_group_key").on(t.id, t.groupId),
		foreignKey({
			name: "threads_task_fk",
			columns: [t.taskId, t.groupId],
			foreignColumns: [chatsTasks.taskId, chatsTasks.groupId],
		}).onDelete("cascade"),
		uniqueIndex("threads_one_per_task_idx")
			.on(t.taskId)
			.where(sql`${t.taskId} is not null`),
		uniqueIndex("threads_one_per_automation_run_idx")
			.on(t.automationRunId)
			.where(sql`${t.automationRunId} is not null`),
		uniqueIndex("threads_one_per_resource_idx")
			.on(t.automationId, t.groupId, t.resourceKey)
			.where(sql`${t.resourceKey} is not null`),
		index("threads_group_active_idx").on(t.groupId, t.lastActiveAt),
		index("threads_automation_active_idx")
			.on(t.automationId, t.lastActiveAt)
			.where(sql`${t.automationId} is not null`),
		index("threads_agent_idx")
			.on(t.agentId)
			.where(sql`${t.agentId} is not null`),
		check(
			"threads_task_or_event_check",
			sql`${t.taskId} is null or (${t.automationId} is null and ${t.automationRunId} is null and ${t.agentId} is null)`,
		),
		check(
			"threads_trigger_has_event_check",
			sql`${t.automationId} is null or ${t.automationRunId} is not null`,
		),
		check(
			"threads_title_check",
			sql`(${t.taskId} is null) = (${t.title} is not null)`,
		),
	],
);

/** How far a person has read a thread. A read only moves forward. */
export const chatsThreadReads = chatsSchema.table(
	"thread_reads",
	{
		userId: uuid("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		threadId: uuid("thread_id")
			.notNull()
			.references(() => chatsThreads.id, { onDelete: "cascade" }),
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
		primaryKey({ columns: [t.userId, t.threadId] }),
		index("thread_reads_thread_idx").on(t.threadId),
	],
);

export const chatsMessages = chatsSchema.table(
	"messages",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		groupId: uuid("group_id")
			.notNull()
			.references(() => chatsGroups.id, { onDelete: "cascade" }),
		/** The thread it is in; null in the chat's main conversation. */
		threadId: uuid("thread_id"),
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
		/** The automation run whose event this message shows: one event message per run. */
		// No foreign key: it would lock automation_runs after automations (a deadlock against run inserts), and a deleted run would leave its event "working".
		automationRunId: uuid("automation_run_id"),
		event: jsonb("event").$type<ChatsMessageEvent>(),
		/** Null while the Dev works on the event. */
		eventStatus: chatsEventStatus("event_status"),
		eventNote: text("event_note"),
		automationChange: jsonb("automation_change").$type<ChatsAutomationChange>(),
		editedAt: timestamp("edited_at", { withTimezone: true }),
		createdAt: createdAt(),
	},
	(t) => [
		foreignKey({
			name: "messages_thread_fk",
			columns: [t.threadId, t.groupId],
			foreignColumns: [chatsThreads.id, chatsThreads.groupId],
		}).onDelete("cascade"),
		index("messages_group_created_idx").on(t.groupId, t.createdAt),
		index("messages_main_created_idx")
			.on(t.groupId, t.createdAt)
			.where(sql`${t.threadId} is null`),
		index("messages_thread_created_idx")
			.on(t.threadId, t.createdAt)
			.where(sql`${t.threadId} is not null`),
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
		index("messages_text_search_idx").using(
			"gin",
			sql`to_tsvector('simple', ${t.text})`,
		),
		uniqueIndex("messages_automation_run_idx")
			.on(t.automationRunId)
			.where(sql`${t.automationRunId} is not null`),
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
		/** The thread it is in; null in the chat's main conversation. */
		threadId: uuid("thread_id"),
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
		foreignKey({
			name: "questions_thread_fk",
			columns: [t.threadId, t.groupId],
			foreignColumns: [chatsThreads.id, chatsThreads.groupId],
		}).onDelete("cascade"),
		index("questions_turn_status_idx").on(t.turnId, t.status),
		index("questions_thread_idx")
			.on(t.threadId)
			.where(sql`${t.threadId} is not null`),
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
export const chatsTurnStartedBy = chatsSchema.enum("turn_started_by", [
	"message",
	"task",
	"task_comment",
	"ask",
	"notice",
	"hello",
	"added",
	"answer",
	"automation",
]);

/** Nobody waited for the turn's answer any more, a newer message replaced it, or its message was deleted. */
export type ChatsTurnStopReason = "cancelled" | "replaced" | "deleted";

/** A turn's trace: its ACP updates from the sandbox, kept as JSON, and the model it ran on. */
export interface ChatsTurnTrace {
	model: string | null;
	updates: Record<string, unknown>[];
	truncated?: boolean;
}

/**
 * One run of an agent. The row is both the lock and the cancel flag: one turn
 * runs per agent at a time, and a newer message in the same group supersedes
 * the agent's message turn or hello there. `startedBy` says what started it;
 * a message or task turn reads its text from `messageId` or `taskId`, every
 * other turn has it in `prompt`.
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
		/** The thread it is in; null in the chat's main conversation. */
		threadId: uuid("thread_id"),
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
		/** The running turn that took this one's event with its own; that turn does its work. */
		joinedTurnId: uuid("joined_turn_id"),
		taskId: uuid("task_id").references(() => tasks.id, {
			onDelete: "set null",
		}),
		/** The automation run that started it; the run's status is read from this turn. */
		// No foreign key: adding one locks automation_runs after automations, which deadlocks against run inserts.
		automationRunId: uuid("automation_run_id"),
		/** The task comment that started it; the Task updates trigger reads its sender, text and task from here. */
		// No foreign key: adding one locks task_notes, and the turn outlives a deleted note.
		taskNoteId: uuid("task_note_id"),
		/** Rows from before it was kept read as `message`. */
		startedBy: chatsTurnStartedBy("started_by").notNull().default("message"),
		status: chatsTurnStatus("status").notNull().default("queued"),
		/** Set once when the turn is queued; a retried step reads it, so a turn never changes runtime. */
		runtime: chatsTurnRuntime("runtime").notNull().default("box"),
		superseded: boolean("superseded").notNull().default(false),
		/** Why a superseded turn was stopped; `turn.ended` says it. */
		stopReason: text("stop_reason").$type<ChatsTurnStopReason>(),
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
		foreignKey({
			name: "turns_thread_fk",
			columns: [t.threadId, t.groupId],
			foreignColumns: [chatsThreads.id, chatsThreads.groupId],
		}).onDelete("cascade"),
		index("turns_agent_status_idx").on(t.agentId, t.status),
		index("turns_open_idx")
			.on(t.status)
			.where(sql`${t.status} in ('queued', 'running')`),
		index("turns_agent_group_created_idx").on(
			t.agentId,
			t.groupId,
			t.createdAt,
		),
		index("turns_task_idx").on(t.taskId).where(sql`${t.taskId} is not null`),
		index("turns_group_idx").on(t.groupId),
		index("turns_thread_created_idx")
			.on(t.threadId, t.createdAt)
			.where(sql`${t.threadId} is not null`),
		index("turns_parent_idx")
			.on(t.parentTurnId)
			.where(sql`${t.parentTurnId} is not null`),
		index("turns_joined_idx")
			.on(t.joinedTurnId)
			.where(sql`${t.joinedTurnId} is not null`),
		index("turns_message_idx")
			.on(t.messageId)
			.where(sql`${t.messageId} is not null`),
		uniqueIndex("turns_automation_run_idx")
			.on(t.automationRunId)
			.where(sql`${t.automationRunId} is not null`),
		check(
			"turns_started_by_check",
			sql`(${t.startedBy} <> 'ask' or ${t.parentTurnId} is not null) and (${t.startedBy} in ('message', 'task') or ${t.prompt} is not null)`,
		),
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
		// For the key of `threads`: a task's thread is in the task's chat.
		unique("tasks_task_group_key").on(t.taskId, t.groupId),
		index("tasks_assignee_agent_idx")
			.on(t.assigneeAgentId)
			.where(sql`${t.assigneeAgentId} is not null`),
		index("tasks_unhandled_time_idx")
			.on(t.scheduledAt, t.assigneeAgentId)
			.where(
				sql`${t.armedVersion} is distinct from ${t.scheduleVersion} and ${t.seriesId} is null`,
			),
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

export const chatsJobKind = chatsSchema.enum("job_kind", ["shell", "monitor"]);
/** How a process stands, as its box reports it. */
export const chatsJobStatus = chatsSchema.enum("job_status", [
	"running",
	"done",
	"failed",
	"killed",
	"timed_out",
	"lost",
]);

/** A background process in an agent's box. The API makes its id. */
export const chatsJobs = chatsSchema.table(
	"jobs",
	{
		id: uuid("id").primaryKey(),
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
		startedAt: timestamp("started_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
		endedAt: timestamp("ended_at", { withTimezone: true }),
		/** The session that started it: its notices go to that session's chat. */
		sessionId: uuid("session_id").references(
			(): AnyPgColumn => chatsSessions.id,
			{ onDelete: "cascade" },
		),
		/** The few words the Dev gave it, for its notices and `list_agents`. */
		description: text("description"),
		/** How long it may run. */
		lifeMs: integer("life_ms"),
		/** Why the API stopped it: `limit` (its time ran out) or `flooded` (a monitor sent too many notices). */
		stopReason: text("stop_reason").$type<"limit" | "flooded">(),
		/** A monitor's notices in the hour from `noticesSince`. */
		notices: integer("notices").notNull().default(0),
		noticesSince: timestamp("notices_since", { withTimezone: true }),
	},
	(t) => [
		index("jobs_agent_running_idx")
			.on(t.agentId)
			.where(sql`${t.status} = 'running'`),
		index("jobs_group_idx").on(t.groupId),
		index("jobs_turn_idx").on(t.turnId).where(sql`${t.turnId} is not null`),
		index("jobs_session_idx")
			.on(t.sessionId)
			.where(sql`${t.sessionId} is not null`),
	],
);

export const chatsSessionKind = chatsSchema.enum("session_kind", [
	"chat",
	"helper",
]);

/**
 * An agent's session in a group; its id keys the session log. One chat
 * session is open per agent in a group's main conversation and in each of its
 * threads: a rollover archives it and opens a new one that names it as the
 * previous one. A helper's session names the session
 * that started it.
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
		/** The thread it is in; null in the chat's main conversation. */
		threadId: uuid("thread_id"),
		kind: chatsSessionKind("kind").notNull(),
		parentSessionId: uuid("parent_session_id").references(
			(): AnyPgColumn => chatsSessions.id,
			{ onDelete: "cascade" },
		),
		// No foreign key: an archived session may go while the one after it stays.
		previousSessionId: uuid("previous_session_id"),
		createdAt: createdAt(),
		archivedAt: timestamp("archived_at", { withTimezone: true }),
	},
	(t) => [
		foreignKey({
			name: "sessions_thread_fk",
			columns: [t.threadId, t.groupId],
			foreignColumns: [chatsThreads.id, chatsThreads.groupId],
		}).onDelete("cascade"),
		uniqueIndex("sessions_one_open_chat_idx")
			.on(t.agentId, t.groupId)
			.where(
				sql`${t.kind} = 'chat' and ${t.archivedAt} is null and ${t.threadId} is null`,
			),
		uniqueIndex("sessions_one_open_thread_idx")
			.on(t.agentId, t.threadId)
			.where(
				sql`${t.kind} = 'chat' and ${t.archivedAt} is null and ${t.threadId} is not null`,
			),
		index("sessions_group_idx").on(t.groupId),
		index("sessions_thread_idx")
			.on(t.threadId)
			.where(sql`${t.threadId} is not null`),
		index("sessions_agent_idx").on(t.agentId),
		index("sessions_parent_idx")
			.on(t.parentSessionId)
			.where(sql`${t.parentSessionId} is not null`),
		check(
			"sessions_kind_parent_check",
			sql`(${t.kind} = 'helper') = (${t.parentSessionId} is not null)`,
		),
	],
);

export const chatsHelperType = chatsSchema.enum("helper_type", [
	"researcher",
	"planner",
	"writer",
	"reviewer",
]);
export const chatsHelperStatus = chatsSchema.enum("helper_status", [
	"running",
	"ended",
]);
/** How a helper's last run ended: `limit` when its steps or time ran out. */
export const chatsHelperStopReason = chatsSchema.enum("helper_stop_reason", [
	"completed",
	"failed",
	"limit",
	"stopped",
	"lost",
]);

/**
 * A Dev's helper, keyed by its session. Its tasks, the Dev's messages and its
 * results are in its session's log; the row says how it stands.
 */
export const chatsHelpers = chatsSchema.table(
	"helpers",
	{
		sessionId: uuid("session_id")
			.primaryKey()
			.references(() => chatsSessions.id, { onDelete: "cascade" }),
		type: chatsHelperType("type").notNull(),
		/** The short name the Dev gave it, to reach it by. */
		name: text("name"),
		/** The few words the Dev gave it, for its notices and `list_agents`. */
		description: text("description").notNull(),
		/** The person of the turn that started or last messaged it, charged for its notice. */
		userId: uuid("user_id").references(() => users.id, {
			onDelete: "set null",
		}),
		/** The turn whose next step takes this helper's result; null in the background. */
		waitingTurnId: uuid("waiting_turn_id").references(() => chatsTurns.id, {
			onDelete: "set null",
		}),
		status: chatsHelperStatus("status").notNull().default("running"),
		stopReason: chatsHelperStopReason("stop_reason"),
		/** The run that owns it now; an older run of the same helper finds it gone. */
		runId: uuid("run_id").notNull(),
		/** When the run took it; a helper that stays running without it lost its run. */
		claimedAt: timestamp("claimed_at", { withTimezone: true }),
		startedAt: timestamp("started_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
		endedAt: timestamp("ended_at", { withTimezone: true }),
	},
	(t) => [
		index("helpers_running_idx")
			.on(t.status)
			.where(sql`${t.status} = 'running'`),
		index("helpers_waiting_turn_idx")
			.on(t.waitingTurnId)
			.where(sql`${t.waitingTurnId} is not null`),
		check(
			"helpers_stop_reason_check",
			sql`(${t.status} = 'running') = (${t.stopReason} is null)`,
		),
	],
);
