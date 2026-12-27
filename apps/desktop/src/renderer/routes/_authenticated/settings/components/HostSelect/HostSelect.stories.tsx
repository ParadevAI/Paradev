import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, within } from "storybook/test";
import { HostSelect, type HostSelectOption } from "./HostSelect";

const HOSTS: HostSelectOption[] = [
	{ id: "local", name: "Sam's MacBook Pro", isLocal: true, isOnline: true },
	{ id: "build", name: "build-box", isLocal: false, isOnline: true },
	{
		id: "gpu",
		name: "gpu-workstation-us-east-1-rack-14-alexandra-konstantinopoulou",
		isLocal: false,
		isOnline: false,
	},
];

const meta = {
	component: HostSelect,
	args: { value: "local", options: HOSTS, onValueChange: fn() },
	decorators: [
		(Story) => (
			<div className="flex w-[268px] justify-end">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof HostSelect>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ThisDevice: Story = {
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByRole("combobox")).toHaveTextContent(
			"This device",
		);
	},
};

export const RemoteOnline: Story = {
	args: { value: "build" },
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByTitle("Online")).toBeVisible();
	},
};

export const RemoteOfflineLongName: Story = {
	args: { value: "gpu" },
	play: async ({ canvasElement }) => {
		const trigger = within(canvasElement).getByRole("combobox");
		const frame = canvasElement.firstElementChild;
		if (!frame) throw new Error("Expected the frame");
		await expect(trigger.getBoundingClientRect().right).toBeLessThanOrEqual(
			frame.getBoundingClientRect().right,
		);
		await expect(trigger.getBoundingClientRect().left).toBeGreaterThanOrEqual(
			frame.getBoundingClientRect().left,
		);
		await expect(within(canvasElement).getByTitle("Offline")).toBeVisible();
	},
};
