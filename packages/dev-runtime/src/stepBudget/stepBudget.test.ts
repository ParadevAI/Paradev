import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	createAgentSession,
	DefaultResourceLoader,
	type ExtensionAPI,
	ModelRuntime,
	SessionManager,
	SettingsManager,
} from "@superset_sh/harness/embed";
import {
	fauxAssistantMessage,
	fauxProvider,
	fauxToolCall,
} from "@superset_sh/harness/embed/ai";
import { Type } from "typebox";
import { stepBudget } from "./stepBudget.ts";

const root = mkdtempSync(join(tmpdir(), "step-budget-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

async function scriptedSession() {
	const runtime = await ModelRuntime.create({
		authPath: join(root, "auth.json"),
		modelsPath: null,
		refreshOnCreate: false,
	});
	const faux = fauxProvider();
	faux.setResponses([
		fauxAssistantMessage([fauxToolCall("tick", {})], { stopReason: "toolUse" }),
		fauxAssistantMessage([fauxToolCall("tick", {})], { stopReason: "toolUse" }),
		fauxAssistantMessage("done"),
	]);
	runtime.registerNativeProvider(faux.provider);
	const ticks: number[] = [];
	const settingsManager = SettingsManager.inMemory({
		compaction: { enabled: false },
		retry: { enabled: false },
	});
	const resourceLoader = new DefaultResourceLoader({
		cwd: root,
		agentDir: root,
		settingsManager,
		noExtensions: true,
		noSkills: true,
		noPromptTemplates: true,
		noThemes: true,
		noContextFiles: true,
		extensionFactories: [
			(pi: ExtensionAPI) =>
				pi.registerTool({
					name: "tick",
					label: "Tick",
					description: "Counts a tick",
					parameters: Type.Object({}),
					async execute() {
						ticks.push(ticks.length);
						return { content: [{ type: "text", text: "ok" }], details: {} };
					},
				}),
		],
	});
	await resourceLoader.reload();
	const { session } = await createAgentSession({
		cwd: root,
		agentDir: root,
		model: faux.getModel(),
		modelRuntime: runtime,
		resourceLoader,
		settingsManager,
		sessionManager: SessionManager.inMemory(root),
	});
	return { session, ticks };
}

test("a 1 ms budget ends the step after one tool round", async () => {
	const { session, ticks } = await scriptedSession();
	let clock = 0;
	const budget = stepBudget(session.agent, { budgetMs: 1, now: () => clock++ });
	await session.prompt("go");
	expect(ticks).toEqual([0]);
	expect(budget.ended).toBe(true);
	session.dispose();
});

test("a budget not spent lets the turn run to its end", async () => {
	const { session, ticks } = await scriptedSession();
	const budget = stepBudget(session.agent, { budgetMs: 1_000, now: () => 0 });
	await session.prompt("go");
	expect(ticks).toEqual([0, 1]);
	expect(budget.ended).toBe(false);
	session.dispose();
});
