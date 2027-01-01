import { expect, test } from "bun:test";
import { resolveAgentLaunchPreferences } from "./resolveAgentLaunchPreferences";

test("nothing saved launches our default model and effort", () => {
	const launch = resolveAgentLaunchPreferences({
		presetId: "claude",
		modelByAgent: {},
		effortByAgent: {},
	});
	expect(launch.model?.id).toBe("opus");
	expect(launch.effort?.id).toBe("high");
});

test("a saved pick is used as written", () => {
	const launch = resolveAgentLaunchPreferences({
		presetId: "claude",
		modelByAgent: { claude: "sonnet" },
		effortByAgent: { claude: "low" },
	});
	expect(launch.model?.id).toBe("sonnet");
	expect(launch.effort?.id).toBe("low");
});

test("Grok Auto does not send a literal model or effort to a new session", () => {
	const launch = resolveAgentLaunchPreferences({
		presetId: "grok",
		modelByAgent: { grok: "default" },
		effortByAgent: { grok: "high" },
	});
	expect(launch.launchModel).toBeNull();
	expect(launch.launchEffort).toBeNull();
});

test.each([
	["grok-5-beta", "Grok 5 Beta", "high"],
	["grok-4.7", "Grok 4.7", "xhigh"],
	["grok-4.6", "Grok 4.6", "xhigh"],
	["grok-4.5", "Grok 4.5", "medium"],
])("the remembered %s pick launches in chat and terminal", (id, label, effort) => {
	const launch = resolveAgentLaunchPreferences({
		presetId: "grok",
		modelByAgent: { grok: id },
		effortByAgent: { grok: effort },
	});
	expect(launch.model).toEqual({ id, label });
	expect(launch.launchModel).toBe(id);
	expect(launch.launchEffort).toBe(effort);
});

test("a model that cannot call tools is not offered, unless it is the saved one", () => {
	const catalog = {
		models: [
			{ id: "chat", label: "Chat" },
			{
				id: "image",
				label: "Image",
				metadata: { provider: "p", toolCall: false },
			},
		],
	};
	const offered = (saved: Record<string, string>) =>
		resolveAgentLaunchPreferences({
			presetId: "opencode",
			modelByAgent: saved,
			effortByAgent: {},
			catalog,
		}).models?.map((model) => model.id);
	expect(offered({ opencode: "chat" })).toEqual(["chat"]);
	expect(offered({ opencode: "image" })).toEqual(["chat", "image"]);
});
