import { afterEach, expect, test } from "bun:test";
import { cleanup, render } from "@testing-library/react";
import { ModelPicker } from "./ModelPicker";

afterEach(cleanup);

test("shows the active profile icon and name alongside the model", () => {
	const iconId =
		"data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'/%3E";
	const view = render(
		<ModelPicker
			agentSwitcher={{
				currentPresetId: "codex",
				activeProfileLabel: "Codex Work",
				agents: [
					{ presetId: "codex", iconId, label: "Codex Work", models: [] },
				],
				onSwitch: () => {},
			}}
			configOptions={[
				{
					id: "model",
					label: "Model",
					category: "model",
					currentValue: "gpt",
					options: [{ id: "gpt", label: "GPT" }],
				},
			]}
			open={false}
			onOpenChange={() => {}}
			onSelect={() => {}}
		/>,
	);

	const trigger = view.getByRole("button", { name: "Codex Work GPT" });
	expect(trigger.querySelector("img")?.getAttribute("src")).toBe(iconId);
});
