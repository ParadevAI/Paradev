import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { claudeProjectDirName } from "@superset/agent-setup/claude-project-links";
import { claudeSessionFiles, claudeSessionStore } from "./claude";

const created: string[] = [];

afterEach(() => {
	for (const path of created.splice(0)) {
		rmSync(path, { recursive: true, force: true });
	}
});

describe("claudeProjectDirName", () => {
	// Expected values come from Claude Code 2.1.282's own encoder.
	test("replaces every non-alphanumeric character", () => {
		expect(
			claudeProjectDirName(
				"/Users/mason/.superset/worktrees/Super set/mason@feat_x",
			),
		).toBe("-Users-mason--superset-worktrees-Super-set-mason-feat-x");
	});

	test("encodes each UTF-16 code unit of a normalized path", () => {
		// Claude Code NFC-normalizes the path first: "e" + U+0301 is one "-".
		expect(claudeProjectDirName("/p/a_b c@\u00e9\u4e2d\u{1F600}")).toBe(
			"-p-a-b-c-----",
		);
		expect(claudeProjectDirName("/p/nfd-e\u0301x")).toBe("-p-nfd--x");
	});

	test("drops trailing separators but keeps a bare root", () => {
		expect(claudeProjectDirName("/work/tree/")).toBe("-work-tree");
		expect(claudeProjectDirName("/work/tree//")).toBe("-work-tree");
		expect(claudeProjectDirName("/")).toBe("-");
	});

	test("hashes only a name longer than 200 characters", () => {
		expect(claudeProjectDirName(`/${"a".repeat(199)}`)).toHaveLength(200);
		expect(claudeProjectDirName(`/${"a".repeat(200)}`)).toMatch(
			/^-a{199}-[0-9a-z]+$/,
		);
	});

	test("truncates a long path and appends Claude's hash of it", () => {
		const path = `/Users/mason/.superset/worktrees/${"a".repeat(180)}/feature_x`;
		const name = claudeProjectDirName(path);
		expect(name).toHaveLength(207);
		expect(name.endsWith("aaaaaaaaaa-2d2ous")).toBe(true);
	});
});

describe("claudeSessionStore.hasSession", () => {
	const sessionId = "44444444-5555-4666-8777-888899990000";

	function configWithProjects(count: number): string {
		const configDir = mkdtempSync(join(tmpdir(), "claude-scan-"));
		created.push(configDir);
		mkdirSync(join(configDir, "projects", claudeProjectDirName("/work/tree")), {
			recursive: true,
		});
		for (let i = 0; i < count; i++) {
			mkdirSync(join(configDir, "projects", `other-${i}`));
		}
		return configDir;
	}

	const ask = (configDir: string) =>
		claudeSessionStore.hasSession?.({
			sessionId,
			worktreePath: "/work/tree",
			env: { CLAUDE_CONFIG_DIR: configDir },
		});

	test("answers false only after searching every project directory", () => {
		expect(ask(configWithProjects(10))).toBe(false);
	});

	test("answers unknown when the search stopped at its cap", () => {
		expect(ask(configWithProjects(5_000))).toBeNull();
	});
});

describe("claudeSessionFiles.parseTurns", () => {
	const parseTurns = claudeSessionFiles.parseTurns as (raw: string) => string[];
	const record = (
		type: "user" | "assistant",
		content: string,
		extra: Record<string, unknown> = {},
	) => JSON.stringify({ type, ...extra, message: { role: type, content } });

	test("skips meta, sidechain, compaction, and tool-steering records", () => {
		const raw = [
			record("user", "<local-command-caveat>caveat</local-command-caveat>", {
				isMeta: true,
			}),
			record("user", "<local-command-caveat>unflagged</local-command-caveat>"),
			record(
				"user",
				"<command-name>/clear</command-name><command-args></command-args>",
			),
			record(
				"user",
				"<command-name>/model</command-name><command-args>opus</command-args>",
			),
			record(
				"user",
				"<command-name>/custom</command-name><command-args></command-args>",
			),
			record("user", "<local-command-stdout>Cleared</local-command-stdout>"),
			record("user", "<local-command-stderr>warn</local-command-stderr>"),
			record("user", "<bash-stdout>ok</bash-stdout>"),
			record("user", "<bash-stderr>err</bash-stderr>"),
			record("user", "[Request interrupted by user for tool use]"),
			record("user", "subagent prompt", { isSidechain: true }),
			record("assistant", "subagent reply", { isSidechain: true }),
			record("user", "compacted summary", { isCompactSummary: true }),
			record(
				"user",
				"<task-notification><status>completed</status></task-notification>",
			),
			record("user", "<agent-message>report from worker</agent-message>"),
			JSON.stringify({
				type: "attachment",
				attachment: {
					type: "queued_command",
					commandMode: "prompt",
					prompt:
						"<task-notification><status>completed</status></task-notification>",
				},
			}),
			record(
				"user",
				"Fix the auth race.<system-reminder>internal note</system-reminder>",
			),
			record("assistant", "Fixed it."),
		].join("\n");

		expect(parseTurns(raw)).toEqual([
			"User: Fix the auth race.",
			"Assistant: Fixed it.",
		]);
	});

	test("keeps custom slash commands with arguments and shell inputs", () => {
		const raw = [
			record(
				"user",
				"<command-message>review</command-message>\n<command-name>/review</command-name>\n<command-args>PR 42 auth flow</command-args>",
			),
			record("user", "<bash-input>bun test</bash-input>"),
			JSON.stringify({
				type: "attachment",
				attachment: {
					type: "queued_command",
					commandMode: "prompt",
					prompt: "Also add a regression test.",
				},
			}),
		].join("\n");

		expect(parseTurns(raw)).toEqual([
			"User: /review PR 42 auth flow",
			"User: ! bun test",
			"User: Also add a regression test.",
		]);
	});

	test("preserves ordinary prompts that quote command or shell tags", () => {
		const quotedCommand =
			"Fix how we parse <command-name>/clear</command-name> in claude.ts";
		const leadingQuotedCommand =
			"<command-name>/clear</command-name> should be ignored only when it is an envelope";
		const quotedBash =
			"Explain this example; do not execute it: <bash-input>echo example</bash-input>";
		const twoBashTags =
			"<bash-input>a</bash-input> vs <bash-input>b</bash-input>";
		const raw = [
			record("user", quotedCommand),
			record("user", leadingQuotedCommand),
			record("user", quotedBash),
			record("user", twoBashTags),
			JSON.stringify({
				type: "attachment",
				attachment: {
					type: "queued_command",
					commandMode: "prompt",
					prompt: quotedBash,
				},
			}),
		].join("\n");

		expect(parseTurns(raw)).toEqual([
			`User: ${quotedCommand}`,
			`User: ${leadingQuotedCommand}`,
			`User: ${quotedBash}`,
			`User: ${twoBashTags}`,
			`User: ${quotedBash}`,
		]);
	});

	test("handles repeated unmatched tags in linear time without dropping text", () => {
		const unmatchedReminders = "<system-reminder>".repeat(5_000);
		const unmatchedCommands = "<command-name>".repeat(5_000);
		const raw = [
			record("user", `keep ${unmatchedReminders}`),
			record("user", unmatchedCommands),
		].join("\n");

		const start = performance.now();
		const turns = parseTurns(raw);
		const elapsedMs = performance.now() - start;

		expect(turns).toEqual([
			`User: keep ${unmatchedReminders}`,
			`User: ${unmatchedCommands}`,
		]);
		expect(elapsedMs).toBeLessThan(100);
	});
});
