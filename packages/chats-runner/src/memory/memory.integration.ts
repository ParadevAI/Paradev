import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TurnContext } from "../hub/hub.ts";
import { openPiSession } from "../pi/pi-session.ts";

const TRIP = "11111111-1111-4111-8111-111111111111";
const DIRECT = "22222222-2222-4222-8222-222222222222";
let agentDir: string;

beforeAll(() => {
	agentDir = mkdtempSync(join(tmpdir(), "runner-memory-"));
	mkdirSync(join(agentDir, "rules"));
	mkdirSync(join(agentDir, "memory"));
	writeFileSync(
		join(agentDir, "rules", `${TRIP}.md`),
		"- Trip costs in euros.\n- Assign tasks to whoever asked.\n",
	);
	writeFileSync(
		join(agentDir, "rules", `${DIRECT}.md`),
		"- Reply short, no emoji.\n",
	);
	writeFileSync(
		join(agentDir, "memory", "you.md"),
		"- Prefers mornings for calls.\n",
	);
	writeFileSync(
		join(agentDir, "AGENTS.md"),
		"You track alice's spending.\n- Remind her about bills every Friday.\n",
	);
});

afterAll(() => rmSync(agentDir, { recursive: true, force: true }));

const _alice = {
	kind: "personal" as const,
	name: "Juniper",
	ownerName: "alice",
};

describe("memory in a live session", () => {
	test("a session re-reads its rules every turn and loads the owner's preferences only on owner turns", async () => {
		const { pi, startTurn } = await openPiSession({
			agentDir,
			sessionId: DIRECT,
			apiUrl: "http://127.0.0.1:9",
			faux: true,
			identity: { kind: "personal", name: "Juniper", ownerName: "alice" },
		});
		const systemPrompt = () =>
			(pi as unknown as { systemPrompt: string }).systemPrompt;
		const run = async (turn: TurnContext) => {
			await pi.prompt(await startTurn(turn, "hello"));
		};

		await run({ env: {}, ownerOneToOne: true });
		expect(systemPrompt()).toContain("- Reply short, no emoji.");
		expect(systemPrompt()).toContain("- Prefers mornings for calls.");
		expect(systemPrompt()).toStartWith(
			"You are Juniper, alice's Dev: their personal assistant.\n\n## You and your folder\nYou belong to alice",
		);
		expect(systemPrompt()).not.toContain("Trip costs");
		expect(systemPrompt()).toContain("about 60 words at most");
		expect(systemPrompt()).toContain("## Your owner's instructions");
		expect(systemPrompt()).toContain(
			"This is your 1:1 with alice, the only place you change it.",
		);
		// pi's own context-file loading stays off: AGENTS.md reaches the prompt once, through our section and its rules.
		expect(systemPrompt().split("You track alice's spending.")).toHaveLength(2);

		// A rule written during a turn is in the next one; a turn that isn't the owner's 1:1 drops the private section.
		writeFileSync(
			join(agentDir, "rules", `${DIRECT}.md`),
			"- Reply short, no emoji.\n- Dates as YYYY-MM-DD.\n",
		);
		await run({ env: {} });
		expect(systemPrompt()).toContain("- Dates as YYYY-MM-DD.");
		expect(systemPrompt()).not.toContain("mornings");
		expect(systemPrompt()).toContain("- Remind her about bills every Friday.");
		expect(systemPrompt()).not.toContain("the only place you change it");
	}, 30_000);

	test("in a group, only another Dev's ask loads the owner's preferences, and only for that turn", async () => {
		const { pi, startTurn } = await openPiSession({
			agentDir,
			sessionId: TRIP,
			apiUrl: "http://127.0.0.1:9",
			faux: true,
			identity: { kind: "personal", name: "Juniper", ownerName: "alice" },
		});
		const systemPrompt = () =>
			(pi as unknown as { systemPrompt: string }).systemPrompt;
		const run = async (turn: TurnContext) => {
			await pi.prompt(await startTurn(turn, "hello"));
		};

		await run({ env: {} });
		expect(systemPrompt()).not.toContain("mornings");
		await run({ env: {}, devAsk: true });
		expect(systemPrompt()).toContain("- Prefers mornings for calls.");
		expect(systemPrompt()).toContain("Answer only what was asked");
		await run({ env: {} });
		expect(systemPrompt()).not.toContain("mornings");
	}, 30_000);
});
