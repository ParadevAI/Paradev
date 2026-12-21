import type { Meta, StoryObj } from "@storybook/react-vite";
import type { Dev } from "@superset/chats-core";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { DevPluginsSection } from "./DevPluginsSection";

const MANY_PLUGINS = [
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

const dev: Dev = {
	id: "dev-relay",
	kind: "personal",
	name: "Relay",
	color: "#4F7CFF",
	ownerId: "person-priya",
	description: "Your personal Dev",
	paradevAccess: true,
	plugins: ["linear", "github"],
};

const meta = {
	component: DevPluginsSection,
	decorators: [
		(Story) => (
			<div className="w-80 bg-background px-4 py-6">
				<Story />
			</div>
		),
	],
	args: { agent: dev, isGroup: false, onManage: fn() },
} satisfies Meta<typeof DevPluginsSection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FewPlugins: Story = {};

export const NoPlugins: Story = {
	args: { agent: { ...dev, paradevAccess: false, plugins: [] } },
};

export const InGroup: Story = { args: { isGroup: true } };

export const ManyPlugins: Story = {
	args: { agent: { ...dev, plugins: MANY_PLUGINS } },
	decorators: [
		(Story) => (
			<div className="h-[480px]">
				<Story />
			</div>
		),
	],
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		const manage = canvas.getByRole("button", { name: "Manage" });
		const frame = canvasElement.querySelector(".w-80");
		expect(manage.getBoundingClientRect().right).toBeLessThanOrEqual(
			frame?.getBoundingClientRect().right ?? 0,
		);
		expect(manage.scrollWidth).toBeLessThanOrEqual(manage.clientWidth);
		await userEvent.hover(canvas.getByText("+7"));
		await waitFor(() =>
			expect(within(document.body).getByText("Neon")).toBeVisible(),
		);
		await userEvent.click(manage);
		expect(args.onManage).toHaveBeenCalledOnce();
	},
};
