import { afterEach, beforeEach, expect, test } from "bun:test";
import type { SessionConfigOption } from "@superset/chat/protocol";
import { AGENT_DEFAULT_OPTION_ID } from "@superset/shared/agent-models";
import { DropdownMenu, DropdownMenuContent } from "@superset/ui/dropdown-menu";

const { cleanup, fireEvent, render, screen } = await import(
	"@testing-library/react"
);
const { createRef } = await import("react");
const { ModelPanel } = await import("./ModelPanel");

const STORAGE_KEY = "chatFavoriteModels";

const agentSwitcher = {
	currentPresetId: "claude-work",
	defaultOptionId: AGENT_DEFAULT_OPTION_ID,
	agents: [
		{
			presetId: "claude-work",
			label: "Claude (work)",
			models: [{ id: "opus", label: "Opus" }],
		},
		{ presetId: "codex-free", label: "Codex (free)", models: [] },
	],
	onSwitch: () => {},
};

beforeEach(() => window.localStorage.removeItem(STORAGE_KEY));
afterEach(cleanup);

const renderPanel = (
	onSwitch: (presetId: string, model: unknown) => void = () => {},
	model?: SessionConfigOption,
	onPick: (value: string) => void = () => {},
) => {
	const searchRef = createRef<HTMLInputElement>();
	render(
		<DropdownMenu open>
			<DropdownMenuContent>
				<ModelPanel
					agentSwitcher={{ ...agentSwitcher, onSwitch }}
					model={model}
					onPick={onPick}
					searchRef={searchRef}
				/>
			</DropdownMenuContent>
		</DropdownMenu>,
	);
};

test("starring another agent's Default row persists it", () => {
	renderPanel();

	fireEvent.click(screen.getByRole("tab", { name: "Codex (free)" }));
	fireEvent.click(screen.getByRole("button", { name: "Add to favorites" }));

	expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "[]")).toEqual([
		{ presetId: "codex-free", id: AGENT_DEFAULT_OPTION_ID, label: "Default" },
	]);
});

test("a stored Default favorite shows in the Favorites tab", () => {
	window.localStorage.setItem(
		STORAGE_KEY,
		JSON.stringify([
			{ presetId: "codex-free", id: AGENT_DEFAULT_OPTION_ID, label: "Default" },
		]),
	);
	renderPanel();

	fireEvent.click(screen.getByRole("tab", { name: "Favorites" }));

	const rows = screen.getAllByRole("menuitem");
	expect(rows).toHaveLength(1);
	expect(rows[0]?.textContent).toMatch(/^DefaultCodex \(free\)/);
	expect(rows[0]?.getAttribute("aria-current")).toBeNull();
});

test("picking a Default favorite switches agent with no model id", () => {
	const switches: Array<{ presetId: string; model: unknown }> = [];
	window.localStorage.setItem(
		STORAGE_KEY,
		JSON.stringify([
			{ presetId: "codex-free", id: AGENT_DEFAULT_OPTION_ID, label: "Default" },
		]),
	);
	renderPanel((presetId, model) => switches.push({ presetId, model }));

	fireEvent.click(screen.getByRole("tab", { name: "Favorites" }));
	fireEvent.click(screen.getByRole("menuitem"));

	expect(switches).toEqual([{ presetId: "codex-free", model: null }]);
});

test("the current agent's Default row is selected without a model control", () => {
	renderPanel();

	const rows = screen.getAllByRole("menuitem");
	expect(rows).toHaveLength(1);
	expect(rows[0]?.getAttribute("aria-current")).toBe("true");
});

test("a Default favorite stays visible when the runtime offers no default", () => {
	const picks: string[] = [];
	const switches: unknown[] = [];
	window.localStorage.setItem(
		STORAGE_KEY,
		JSON.stringify([
			{
				presetId: "claude-work",
				id: AGENT_DEFAULT_OPTION_ID,
				label: "Default",
			},
		]),
	);
	renderPanel(
		(presetId) => switches.push(presetId),
		{
			id: "model",
			label: "Model",
			category: "model",
			currentValue: "opus",
			options: [{ id: "opus", label: "Opus" }],
		},
		(value) => picks.push(value),
	);

	fireEvent.click(screen.getByRole("tab", { name: "Favorites" }));
	const row = screen.getByRole("menuitem");
	expect(row.textContent).toMatch(/^DefaultClaude \(work\)/);
	fireEvent.click(row);

	expect(picks).toEqual([]);
	expect(switches).toEqual([]);
});
