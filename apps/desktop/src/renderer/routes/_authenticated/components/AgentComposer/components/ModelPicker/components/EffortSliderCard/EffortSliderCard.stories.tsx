import type { Meta, StoryObj } from "@storybook/react-vite";
import type { SessionConfigOption } from "@superset/chat/protocol";
import { getAgentEfforts } from "@superset/shared/agent-models";
import { expect, fn, userEvent, within } from "storybook/test";
import { EffortSliderCard } from "./EffortSliderCard";

const effort: SessionConfigOption = {
	id: "effort",
	label: "Effort",
	category: "thought_level",
	currentValue: "high",
	options: [
		{ id: "low", label: "Low" },
		{ id: "medium", label: "Medium" },
		{ id: "high", label: "High" },
		{ id: "xhigh", label: "xHigh" },
	],
};

function toggle(id: string, label: string, on: boolean): SessionConfigOption {
	return {
		id,
		label,
		currentValue: on ? "on" : "off",
		options: [
			{ id: "on", label: "On" },
			{ id: "off", label: "Off" },
		],
	};
}

const meta = {
	component: EffortSliderCard,
	args: { effort, speed: undefined, onSelect: fn() },
	decorators: [
		(Story) => (
			<div className="w-[296px] rounded-lg border bg-popover p-1">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof EffortSliderCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const EffortOnly: Story = {};

export const AstraPersistent: Story = {
	args: {
		effort: {
			...effort,
			currentValue: "ultra",
			options: getAgentEfforts("codex", "gpt-6.3-astra").map(
				({ id, label }) => ({
					id,
					label,
				}),
			),
		},
	},
	play: async ({ args, canvasElement }) => {
		within(canvasElement).getByRole("slider").focus();
		await userEvent.keyboard("{ArrowRight}");
		await expect(args.onSelect).toHaveBeenCalledWith("effort", "persistent");
	},
};

export const Fast: Story = {
	args: { speed: toggle("fast", "Fast mode", false) },
	play: async ({ args, canvasElement }) => {
		const button = within(canvasElement).getByRole("button", { name: "Fast" });
		await expect(button).toHaveAttribute("aria-pressed", "false");
		await userEvent.click(button);
		await expect(args.onSelect).toHaveBeenCalledWith("fast", "on");
	},
};

export const Ultrafast: Story = {
	args: {
		speed: {
			id: "speed",
			label: "Speed",
			category: "speed",
			currentValue: "ultrafast",
			options: [
				{ id: "off", label: "Off" },
				{ id: "on", label: "Fast mode" },
				{ id: "ultrafast", label: "Ultrafast mode" },
			],
		},
	},
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("button", { name: "Ultrafast" }),
		).toHaveAttribute("aria-pressed", "true");
		await userEvent.click(canvas.getByRole("button", { name: "Fast" }));
		await expect(args.onSelect).toHaveBeenCalledWith("speed", "on");
	},
};

export const FastOnWithThinking: Story = {
	args: {
		speed: toggle("fast", "Fast", true),
		thinking: toggle("thinking", "Thinking", false),
	},
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByRole("button", { name: "Fast" })).toHaveAttribute(
			"aria-pressed",
			"true",
		);
		await userEvent.click(canvas.getByRole("button", { name: "Thinking" }));
		await expect(args.onSelect).toHaveBeenCalledWith("thinking", "on");
	},
};

export const LongEffortLabel: Story = {
	args: {
		effort: {
			...effort,
			options: effort.options.map((option) => ({
				...option,
				label: `${option.label} reasoning with an extended thinking budget`,
			})),
		},
		speed: toggle("fast", "Fast", false),
		thinking: toggle("thinking", "Thinking", true),
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const label = canvas.getByText(/^High reasoning/);
		const labelBox = label.getBoundingClientRect();
		const fastBox = canvas
			.getByRole("button", { name: "Fast" })
			.getBoundingClientRect();
		const thinkingBox = canvas
			.getByRole("button", { name: "Thinking" })
			.getBoundingClientRect();
		await expect(label.scrollWidth).toBeGreaterThan(label.clientWidth);
		await expect(labelBox.left).toBeGreaterThanOrEqual(fastBox.right);
		await expect(labelBox.right).toBeLessThanOrEqual(thinkingBox.left);
	},
};
