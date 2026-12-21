import { expect, test } from "bun:test";
import { devRunPrompt, EVENT_HINT } from "./devRunPrompt";

const AT = new Date("2026-12-21T09:30:00Z");

const pushEvent = (payload: unknown) => ({
	provider: "github",
	eventType: "push",
	title: "Push to main",
	url: "https://github.com/acme/app/commit/abc",
	actorLogin: "ada",
	ref: "refs/heads/main",
	repositoryId: "42",
	payload,
});

test("the prompt is the Automation header, the instructions, then the normalized event", () => {
	const prompt = devRunPrompt({
		name: "Release notes",
		instructions: "Write the release notes for this push.",
		triggerKind: "github",
		at: AT,
		event: pushEvent({ commits: 3 }),
	});
	expect(prompt).toBe(
		[
			"## Automation",
			"Automation: Release notes",
			"Trigger: github",
			"Time: 2026-12-21 09:30 UTC",
			EVENT_HINT,
			"",
			"Write the release notes for this push.",
			"",
			"The event that started it:",
			JSON.stringify(
				{
					github: {
						eventType: "push",
						title: "Push to main",
						url: "https://github.com/acme/app/commit/abc",
						actor: "ada",
						ref: "refs/heads/main",
						repositoryId: "42",
						payload: { commits: 3 },
					},
				},
				null,
				2,
			),
		].join("\n"),
	);
});

test("a schedule run has no event part", () => {
	const prompt = devRunPrompt({
		name: "Morning digest",
		instructions: "Post the digest.",
		triggerKind: "schedule",
		at: AT,
		event: null,
	});
	expect(prompt).toBe(
		`## Automation\nAutomation: Morning digest\nTrigger: schedule\nTime: 2026-12-21 09:30 UTC\n${EVENT_HINT}\n\nPost the digest.`,
	);
});

test("a large event is cut so the whole prompt fits, and says so", () => {
	const prompt = devRunPrompt(
		{
			name: "Triage",
			instructions: "Triage it.",
			triggerKind: "github",
			at: AT,
			event: pushEvent({ body: "x".repeat(50_000) }),
		},
		4_000,
	);
	expect(prompt.length).toBeLessThanOrEqual(4_000);
	expect(prompt).toContain("Triage it.");
	expect(prompt).toContain("(The event's payload was cut to fit.)");
});

test("the header names the event's message, so the Dev can reply to it", () => {
	const prompt = devRunPrompt({
		name: "Morning digest",
		instructions: "Post the digest.",
		triggerKind: "schedule",
		at: AT,
		event: null,
		eventMessageId: "1a2b3c4d-0000-4000-8000-000000000000",
	});
	expect(prompt).toContain("\nEvent message: #1a2b3c4d\n");
});
