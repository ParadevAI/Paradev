import { describe, expect, test } from "bun:test";
import { parseAgentReply } from "./parseAgentReply";

const browser = '::browser-complete{ title="Checked an \\"example\\" page" }';
const archive = "::archive-thread{}";
const automationList = '\uE200genui\uE202{"list_automations":{}}\uE201';
const automation =
	'\uE200genui\uE202{"display_automation":{"automation_id":"Automation_0123456789abcdef0123456789abcdef"}}\uE201';
const citation = [
	"<oai-mem-citation>",
	"<citation_entries>",
	"notes.md:1-3|note=[Used the project conventions]",
	"</citation_entries>",
	"<rollout_ids>id</rollout_ids>",
	"</oai-mem-citation>",
].join("\n");
const notification =
	"<task-notification><task-id>t</task-id><status>completed</status></task-notification>";

describe("agent reply metadata", () => {
	test("separates Codex controls from Markdown in order", () => {
		const text = [
			browser,
			"See the [result](file.md).",
			archive,
			citation,
			"Done.",
		].join("\r\n");
		expect(parseAgentReply(text, "codex-acp")).toEqual({
			text: "See the [result](file.md).\r\nDone.",
			metadata: [
				{ kind: "browser-complete", raw: browser },
				{ kind: "archive-thread", raw: archive },
				{ kind: "memory-citation", raw: citation },
			],
		});
	});
	test("keeps surrounding text when a citation is attached to a sentence", () => {
		const alternate = citation.replace(
			"<oai-mem-citation>",
			"[oai-mem-citation]",
		);
		expect(parseAgentReply(`Done.${alternate} Next.`, "codex").text).toBe(
			"Done. Next.",
		);
	});
	test("separates Codex automation cards from the scheduling confirmation", () => {
		const confirmation = "Scheduled a review for **Monday**.\n\n";
		expect(parseAgentReply(confirmation + automation, "codex-acp")).toEqual({
			text: confirmation,
			metadata: [{ kind: "display-automation", raw: automation }],
		});
		expect(parseAgentReply(`Done.${automation} Next.`, "codex").text).toBe(
			"Done. Next.",
		);
	});
	test("gives a standalone automation a destination only when the reply ends", () => {
		expect(parseAgentReply(automation, "codex", true).text).toBe("");
		expect(parseAgentReply(automation, "codex").text).toBe(
			"<https://chatgpt.com/tasks>",
		);
	});
	test("handles multiple cards and a formatted task list without joining lines", () => {
		const list = automationList.replace(":{}", ": {\n  }");
		const text = [automation, "Scheduled.", automation, list, "Done."].join(
			"\r\n",
		);
		expect(parseAgentReply(text, "codex-acp").text).toBe(
			"Scheduled.\r\n<https://chatgpt.com/tasks>\r\nDone.",
		);
	});
	test("keeps literal widgets outside Codex and rejects unexpected task list fields", () => {
		const text = automation + automationList;
		expect(parseAgentReply(text, "claude-acp").text).toBe(text);
		const example = automationList.replace("{}", '{"description":"Keep this"}');
		expect(parseAgentReply(example, "codex").text).toBe(example);
	});
	test("keeps quoted automation examples literal", () => {
		const quoted = [
			"> ~~~json",
			`> ${automation}`,
			"> ~~~",
			"",
			`>     ${automationList}`,
		].join("\n");
		expect(parseAgentReply(quoted, "codex").text).toBe(quoted);
	});
	test("an unclosed unknown widget cannot hide the rest of a live reply", () => {
		for (const body of [
			'{"unknown_widget":{}}',
			'{"display_automation":{"title":"Example"}}',
		]) {
			const text = `\uE200genui\uE202${body}\nNext step.`;
			expect(parseAgentReply(text, "codex", true).text).toBe(text);
		}
	});
	test("holds unfinished controls while streaming and restores incomplete examples on replay", () => {
		for (const block of [
			browser,
			archive,
			citation,
			automation,
			automationList,
		]) {
			for (let i = 1; i < block.length; i++) {
				expect(
					parseAgentReply(`Reply.\n${block.slice(0, i)}`, "codex", true).text,
				).toBe("Reply.\n");
			}
			expect(parseAgentReply(`Reply.\n${block}`, "codex", true).text).toBe(
				block === automationList
					? "Reply.\n<https://chatgpt.com/tasks>"
					: "Reply.\n",
			);
			const example = block.slice(0, -1);
			expect(parseAgentReply(example, "codex").text).toBe(example);
		}
	});
	test("keeps code, malformed directives, plans and controls that carry user content", () => {
		const text = [
			"~~~md",
			"~~~example",
			browser,
			citation,
			automation,
			"~~~",
			`\`${automation}\``,
			`    ${automation}`,
			automation.replace("display_automation", "unknown_widget"),
			automation.replace(
				'{"automation_id"',
				'{"title":"Keep this","automation_id"',
			),
			automation.replace("automation_id", "missing"),
			"`multiline",
			archive,
			"`",
			`    ${browser}`,
			citation
				.split("\n")
				.map((line) => `    ${line}`)
				.join("\n"),
			'::browser-complete{title=" "}',
			'::browser-complete{title="Done" extra="keep"}',
			'::archive-thread{reason="Keep this"}',
			'::code-comment{title="Review this"}',
			"::unknown{}",
			"<proposed_plan>Ship it</proposed_plan>",
			"<oai-mem-citation>sample</oai-mem-citation>",
			notification,
		].join("\n");
		expect(parseAgentReply(text, "codex")).toEqual({ text, metadata: [] });
	});
	test("uses the task notification format only for agents that emit it on replay", () => {
		const text = [browser, notification, "Done."].join("\n");
		for (const harness of ["claude-code", "claude-acp", "agy-acp"]) {
			expect(parseAgentReply(text, harness)).toEqual({
				text: `${browser}\nDone.`,
				metadata: [{ kind: "task-notification", raw: notification }],
			});
		}
		for (const harness of [undefined, "pi-acp", "opencode-acp", "other"]) {
			expect(parseAgentReply(text, harness)).toEqual({ text, metadata: [] });
		}
	});
});

test("keeps code in list items and reads the directive after the list", () => {
	for (const [marker, indent] of [
		["- ", "  "],
		["10. ", "    "],
	] as const) {
		const example = [
			`${marker}~~~text`,
			indent + archive,
			`${indent}~~~`,
			"",
			"Done.",
		].join("\n");
		expect(parseAgentReply(`${example}\n${browser}`, "codex").text).toBe(
			`${example}\n`,
		);
	}
});

test("a completed directive followed by prose is visible before the stream ends", () => {
	const text = `${browser} is the browser status format.`;
	expect(parseAgentReply(text, "codex", true).text).toBe(text);
});

test("a task notification in an indented code example stays literal", () => {
	const text = `Example\n\n    ${notification}\n\nDone.`;
	expect(parseAgentReply(text, "claude-acp").text).toBe(text);
});
