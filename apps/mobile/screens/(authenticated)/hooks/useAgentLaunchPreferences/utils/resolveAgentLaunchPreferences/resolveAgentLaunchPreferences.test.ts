import { expect, test } from "bun:test";
import { resolveAgentLaunchPreferences } from "./resolveAgentLaunchPreferences";

test("nothing saved launches our default model and effort", () => {
	const launch = resolveAgentLaunchPreferences({
		presetId: "codex",
		modelByAgent: {},
		effortByAgent: {},
	});
	expect(launch.model?.id).toBe("gpt-6.3-astra");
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
