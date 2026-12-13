import type { Meta, StoryObj } from "@storybook/react-vite";
import { AGENT_DEFAULT_OPTION_ID } from "@superset/shared/agent-models";
import { DropdownMenu, DropdownMenuContent } from "@superset/ui/dropdown-menu";
import { createRef, useRef } from "react";
import { expect, fn, userEvent, within } from "storybook/test";
import { ModelPanel } from "./ModelPanel";

const meta = {
	component: ModelPanel,
	render: function Render(args) {
		const searchRef = useRef<HTMLInputElement>(null);
		return <ModelPanel {...args} searchRef={searchRef} />;
	},
	args: {
		searchRef: createRef<HTMLInputElement>(),
		onPick: fn(),
		model: {
			id: "model",
			label: "Model",
			currentValue: AGENT_DEFAULT_OPTION_ID,
			options: [{ id: AGENT_DEFAULT_OPTION_ID, label: "Default" }],
		},
		agentSwitcher: {
			currentPresetId: "claude",
			defaultOptionId: AGENT_DEFAULT_OPTION_ID,
			agents: [
				{ presetId: "claude", label: "Claude", models: [] },
				{ presetId: "codex", label: "Codex", models: [] },
			],
			onSwitch: fn(),
		},
	},
	beforeEach: () => {
		const previous = localStorage.getItem("chatFavoriteModels");
		localStorage.removeItem("chatFavoriteModels");
		return () => {
			if (previous === null) localStorage.removeItem("chatFavoriteModels");
			else localStorage.setItem("chatFavoriteModels", previous);
		};
	},
	decorators: [
		(Story) => (
			<DropdownMenu open>
				<DropdownMenuContent>
					<Story />
				</DropdownMenuContent>
			</DropdownMenu>
		),
	],
} satisfies Meta<typeof ModelPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SelectedDefault: Story = {
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement.ownerDocument.body);
		const row = await canvas.findByRole("menuitem");
		await expect(row).toHaveAttribute("aria-current", "true");
		await userEvent.click(row);
		await expect(args.onPick).toHaveBeenCalledWith(AGENT_DEFAULT_OPTION_ID);
	},
};

export const FavoriteDefault: Story = {
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement.ownerDocument.body);
		await userEvent.click(await canvas.findByRole("tab", { name: "Codex" }));
		await userEvent.click(
			canvas.getByRole("button", { name: "Add to favorites" }),
		);
		await userEvent.click(canvas.getByRole("tab", { name: "Favorites" }));
		const row = canvas.getByRole("menuitem");
		await expect(row).toHaveTextContent("Default");
		await expect(row).toHaveTextContent("Codex");
		await userEvent.click(row);
		await expect(args.agentSwitcher?.onSwitch).toHaveBeenCalledWith(
			"codex",
			null,
		);
	},
};

export const EmptyFavorites: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement.ownerDocument.body);
		await userEvent.click(
			await canvas.findByRole("tab", { name: "Favorites" }),
		);
		await expect(canvas.queryAllByRole("menuitem")).toHaveLength(0);
	},
};

export const AgentTabTooltips: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement.ownerDocument.body);
		await userEvent.hover(canvas.getByRole("tab", { name: "Codex" }));
		await expect(await canvas.findByRole("tooltip")).toHaveTextContent("Codex");
	},
};
