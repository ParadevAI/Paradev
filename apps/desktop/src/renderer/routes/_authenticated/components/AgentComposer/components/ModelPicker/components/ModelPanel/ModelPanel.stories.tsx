import type { Meta, StoryObj } from "@storybook/react-vite";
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
			currentValue: "opus",
			options: [{ id: "opus", label: "Opus" }],
		},
		agentSwitcher: {
			currentPresetId: "claude",
			agents: [
				{ presetId: "claude", label: "Claude", models: [] },
				{ presetId: "codex", label: "Codex", models: [] },
			],
			onSwitch: fn(),
		},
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

export const AgentTabTooltips: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement.ownerDocument.body);
		await userEvent.hover(canvas.getByRole("tab", { name: "Codex" }));
		await expect(await canvas.findByRole("tooltip")).toHaveTextContent("Codex");
	},
};
