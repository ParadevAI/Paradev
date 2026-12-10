import type { Meta, StoryObj } from "@storybook/react-vite";
import { LuPlug } from "react-icons/lu";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { DevPluginIcons } from "./DevPluginIcons";

const MANY_PLUGINS = [
	"paradev",
	"linear",
	"github",
	"sentry",
	"notion",
	"slack",
	"vercel",
	"figma",
	"stripe",
	"gmail",
	"posthog",
	"neon",
];

const meta = {
	component: DevPluginIcons,
	decorators: [
		(Story) => (
			<div className="flex w-[420px] justify-end bg-background p-6">
				<div className="flex h-8 items-center gap-2 rounded-lg px-2 text-muted-foreground text-sm">
					<LuPlug className="size-3.5" />
					<Story />
				</div>
			</div>
		),
	],
	args: { plugins: MANY_PLUGINS.slice(0, 3) },
} satisfies Meta<typeof DevPluginIcons>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Few: Story = {};

export const AtLimit: Story = { args: { plugins: MANY_PLUGINS.slice(0, 5) } };

export const Overflow: Story = { args: { plugins: MANY_PLUGINS } };

export const OverflowHovered: Story = {
	args: { plugins: MANY_PLUGINS },
	decorators: [
		(Story) => (
			<div className="h-[420px]">
				<Story />
			</div>
		),
	],
	play: async ({ canvasElement }) => {
		await userEvent.hover(within(canvasElement).getByText("+7"));
		const body = within(document.body);
		await waitFor(() => {
			expect(body.getByText("Paradev")).toBeVisible();
			expect(body.getByText("GitHub")).toBeVisible();
		});
		expect(body.getAllByRole("listitem")).toHaveLength(MANY_PLUGINS.length);
	},
};
