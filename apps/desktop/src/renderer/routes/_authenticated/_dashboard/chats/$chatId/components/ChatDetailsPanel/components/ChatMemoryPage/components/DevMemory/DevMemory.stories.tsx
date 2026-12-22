import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { StoryCloudTrpcProvider } from "renderer/lib/storybook/StoryCloudTrpcProvider";
import { expect, within } from "storybook/test";
import { GROUP, MEMORY, STATE } from "../../../../fixtures";
import { DevMemory } from "./DevMemory";

const dev = STATE.devs["m-trip"];
if (!dev) throw new Error("The fixture has no group Dev");

const answering =
	(answer: () => unknown): Decorator =>
	(Story) => (
		<StoryCloudTrpcProvider answers={{ "chats.devMemory": answer }}>
			<Story />
		</StoryCloudTrpcProvider>
	);

const meta = {
	component: DevMemory,
	decorators: [
		(Story) => (
			<div className="w-80 bg-background p-4">
				<Story />
			</div>
		),
	],
	args: { dev, chatId: GROUP.id, named: false },
} satisfies Meta<typeof DevMemory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Loading: Story = {};

export const InAGroup: Story = {
	args: { named: true },
	decorators: [answering(() => MEMORY)],
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("heading", { level: 3, name: args.dev.name }),
		).toBeVisible();
		await expect(await canvas.findByText("This chat's rules")).toBeVisible();
		await expect(canvas.queryByText("About you")).toBeNull();
	},
};

export const OwnersOwnDev: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).queryByRole("heading", { level: 3 }),
		).toBeNull();
	},
	decorators: [
		answering(() => ({
			...MEMORY,
			about: "Lives in Berlin. Prefers window seats.",
		})),
	],
};

export const NotReadableYet: Story = {
	decorators: [answering(() => ({ available: false }))],
};

export const Failed: Story = {
	decorators: [
		answering(() => {
			throw new Error("The Dev's computer is asleep");
		}),
	],
};
