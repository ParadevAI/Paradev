import type { TriggerConfigInput } from "@superset/shared/automation-triggers";

type AppKind = Exclude<TriggerConfigInput["kind"], "webhook">;

interface EventFields {
	/** What `--config` takes, the most useful first. */
	config: string[];
	needs?: string[];
}

export interface TriggerAppSpec {
	name: string;
	/** Each event with its fields. A schedule has one, with no slug. */
	events: Record<string, EventFields>;
}

const each = (events: string[], fields: EventFields) =>
	Object.fromEntries(events.map((event) => [event, fields]));

const GITHUB = ["repositories", "actor", "branches", "labels"];
const ISSUE = ["teams", "projects", "labels"];

/** What a Dev can listen to. A webhook is left out: only a person can set up its secret. */
export const TRIGGER_APPS: Record<AppKind, TriggerAppSpec> = {
	schedule: {
		name: "Schedule",
		events: {
			"": {
				config: ["rrule", "timezone", "dtstart"],
				needs: ["rrule", "timezone"],
			},
		},
	},
	slack: {
		name: "Slack",
		events: {
			message_in_channel: {
				config: [
					"channels",
					"actor",
					"messageFilter",
					"includeThreadReplies",
					"completionReaction",
				],
				needs: ["channels"],
			},
			reaction_added: {
				config: ["channels", "emoji", "actor", "messageFilter"],
				needs: ["channels"],
			},
			channel_created: { config: ["actor", "messageFilter"] },
		},
	},
	github: {
		name: "GitHub",
		events: {
			...each(
				[
					"pull_request.opened",
					"draft_opened",
					"pull_request.pushed",
					"pull_request.merged",
					"pull_request.closed",
					"push_to_branch",
					"label_change",
					"checks_completed",
					"pr_review_comment",
					"pr_review_submitted.approved",
					"pr_review_submitted.changes_requested",
					"pr_review_submitted.commented",
					"pr_review_submitted.any",
					"review_thread.resolved",
					"review_thread.unresolved",
					"review_thread.any",
					"workflow_run.success",
					"workflow_run.failure",
					"workflow_run.cancelled",
					"workflow_run.any",
				],
				{ config: GITHUB },
			),
			...each(["pull_request.assigned", "pull_request.review_requested"], {
				config: [...GITHUB, "assignee"],
			}),
			...each(["comment_added", "issue_comment"], {
				config: [...GITHUB, "subjectAuthor", "commentFilter"],
			}),
			...each(
				[
					"release.published",
					"release.created",
					"release.edited",
					"release.unpublished",
					"release.deleted",
				],
				{ config: ["repositories", "actor"] },
			),
		},
	},
	linear: {
		name: "Linear",
		events: {
			"issue.created": { config: ISSUE },
			"issue.status_changed": { config: [...ISSUE, "toStatus", "assignee"] },
			"issue.assigned": { config: [...ISSUE, "assignee"] },
			"cycle.ended": { config: ["teams"] },
		},
	},
	sentry: {
		name: "Sentry",
		events: each(
			[
				"issue.created",
				"issue.resolved",
				"issue.assigned",
				"issue.archived",
				"issue.unresolved",
				"issue.any",
			],
			{ config: ["projects", "level"] },
		),
	},
	notion: {
		name: "Notion",
		events: {
			"data_source.content_updated": { config: ["dataSources"] },
			"comment.created": { config: ["dataSources", "pages", "actor"] },
			"comment.mentioned": {
				config: ["dataSources", "pages", "mentionedUser"],
			},
		},
	},
	microsoft_teams: {
		name: "Microsoft Teams",
		events: {
			message_in_channel: {
				config: ["teams", "channels", "actor", "messageFilter"],
			},
			channel_created: { config: ["teams", "messageFilter"] },
		},
	},
	gmail: {
		name: "Gmail",
		events: {
			"message.received": {
				config: ["from", "to", "subjectFilter", "labels", "hasAttachment"],
			},
		},
	},
};

export const isTriggerApp = (app: string): app is AppKind =>
	Object.hasOwn(TRIGGER_APPS, app);

/** An app as people know it, also for a kind no Dev can add. */
export const appName = (kind: string) =>
	isTriggerApp(kind)
		? TRIGGER_APPS[kind].name
		: kind === "webhook"
			? "Webhook"
			: kind;
