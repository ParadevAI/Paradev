import type { Meta, StoryObj } from "@storybook/react-vite";
import { type ComponentProps, useState } from "react";
import { StoryCloudTrpcProvider } from "renderer/lib/storybook/StoryCloudTrpcProvider";
import { StoryRouter } from "renderer/lib/storybook/StoryRouter";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { ChatDetailsPanel } from "./ChatDetailsPanel";
import { DIRECT, GROUP, MEMBERS, MEMORY, NOW, STATE } from "./fixtures";

type Props = ComponentProps<typeof ChatDetailsPanel>;

function Panel(args: Props) {
	const [page, setPage] = useState(args.page);
	const [scope, setScope] = useState(args.scope);
	return (
		<ChatDetailsPanel
			{...args}
			page={page}
			scope={scope}
			onPage={(next) => {
				args.onPage(next);
				setPage(next);
			}}
			onScope={(next) => {
				args.onScope(next);
				setScope(next);
			}}
		/>
	);
}

const meta = {
	component: ChatDetailsPanel,
	args: {
		state: STATE,
		chat: GROUP,
		title: GROUP.title,
		now: NOW,
		page: "home",
		scope: undefined,
		onPage: fn(),
		onScope: fn(),
		onOpenTask: fn(),
		onToggleTask: fn(),
		onClose: fn(),
	},
	render: (args) => (
		<StoryRouter>
			<StoryCloudTrpcProvider
				answers={{
					"chats.devMemory": () => MEMORY,
					"organization.listMembers": () => MEMBERS,
				}}
			>
				<div className="flex h-[720px] justify-end bg-background">
					<Panel {...args} />
				</div>
			</StoryCloudTrpcProvider>
		</StoryRouter>
	),
} satisfies Meta<typeof ChatDetailsPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const GroupHome: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByRole("button", { name: "Trip" })).toHaveAttribute(
			"aria-pressed",
			"true",
		);
		await expect(
			canvas.getByRole("button", { name: /^Tasks/ }),
		).toHaveAccessibleName("Tasks 2 open");
		await userEvent.click(canvas.getByRole("button", { name: "All" }));
		await expect(args.onScope).toHaveBeenCalledWith(null);
		await expect(
			canvas.getByRole("button", { name: /^Tasks/ }),
		).toHaveAccessibleName("Tasks 3 open");
	},
};

export const DirectHome: Story = {
	args: { chat: DIRECT, title: "Juniper" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.queryByRole("group")).toBeNull();
		await userEvent.click(canvas.getByRole("button", { name: "Edit" }));
		await waitFor(() =>
			expect(
				within(document.body).getByRole("dialog", { name: "Edit Dev" }),
			).toBeVisible(),
		);
	},
};

export const OpenATask: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: /^Tasks/ }));
		await expect(args.onPage).toHaveBeenLastCalledWith("tasks");
		await expect(
			canvas.getByRole("complementary", { name: "Trip, Tasks" }),
		).toBeVisible();
		await expect(
			canvas.queryByText("Find a dinner place for Saturday"),
		).toBeNull();
		await expect(
			canvas.queryByRole("button", { name: /new task/i }),
		).toBeNull();
		await userEvent.click(canvas.getByText("Book the flights to Lisbon"));
		await expect(args.onOpenTask).toHaveBeenCalledWith("t-flights");
		await userEvent.click(
			canvas.getByRole("button", {
				name: "Complete Book the flights to Lisbon",
			}),
		);
		await expect(args.onToggleTask).toHaveBeenCalledWith("t-flights");
		await expect(args.onOpenTask).toHaveBeenCalledTimes(1);
		const breadcrumb = canvas.getByRole("navigation", { name: "Breadcrumb" });
		await userEvent.click(
			within(breadcrumb).getByRole("button", { name: "Trip" }),
		);
		await expect(args.onPage).toHaveBeenLastCalledWith("home");
		await expect(canvas.getByRole("button", { name: /^People/ })).toBeVisible();
	},
};

export const NoTasks: Story = {
	args: { chat: DIRECT, title: "Juniper", page: "tasks" },
};

export const Plugins: Story = {
	args: { chat: DIRECT, title: "Juniper", page: "plugins" },
};

export const PluginsOfTheGroupsDev: Story = {
	args: { page: "plugins" },
};

export const Memory: Story = {
	args: { page: "memory" },
};

export const People: Story = {
	args: { page: "people" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.queryByRole("group")).toBeNull();
		await expect(await canvas.findByText("Mateo Alvarez")).toBeVisible();
		await expect(canvas.queryAllByText("Priya")).toHaveLength(1);
	},
};
