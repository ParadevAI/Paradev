import { expect, test } from "bun:test";
import {
	draftTriggerSchema,
	githubTriggerEventValues,
	gmailTriggerEventValues,
	linearTriggerEventValues,
	microsoftTeamsTriggerEventValues,
	notionTriggerEventValues,
	sentryTriggerEventValues,
	slackTriggerEventValues,
} from "@superset/shared/automation-triggers";
import { TRIGGER_APPS } from "./triggerCatalogue";

const EVENTS = {
	slack: slackTriggerEventValues,
	github: githubTriggerEventValues,
	linear: linearTriggerEventValues,
	sentry: sentryTriggerEventValues,
	notion: notionTriggerEventValues,
	microsoft_teams: microsoftTeamsTriggerEventValues,
	gmail: gmailTriggerEventValues,
};

test("every event of every app is offered, and each field is one its config has", () => {
	for (const [app, events] of Object.entries(EVENTS)) {
		const offered = TRIGGER_APPS[app as keyof typeof EVENTS].events;
		expect(Object.keys(offered).sort()).toEqual([...events].sort());
		for (const [event, { config }] of Object.entries(offered)) {
			const parsed = draftTriggerSchema.parse({ config: { kind: app, event } });
			expect(Object.keys(parsed.config)).toEqual(
				expect.arrayContaining(config),
			);
		}
	}
});
