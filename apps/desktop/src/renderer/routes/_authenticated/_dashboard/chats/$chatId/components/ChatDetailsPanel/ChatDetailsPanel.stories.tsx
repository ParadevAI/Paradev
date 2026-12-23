import type { Meta, StoryObj } from "@storybook/react-vite";
import { type ComponentProps, useState } from "react";
import { StoryCloudTrpcProvider } from "renderer/lib/storybook/StoryCloudTrpcProvider";
import { StoryRouter } from "renderer/lib/storybook/StoryRouter";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { ChatDetailsPanel } from "./ChatDetailsPanel";
import {
	DIRECT,
	GROUP,
	GROUP_PLUGINS,
	INSTALLED_PLUGINS,
	MEMBERS,
	MEMORY,
	NOW,
	OWN_TRIGGERS,
	STATE,
	SUPPORT_EVENTS,
	TRIGGERS,
} from "./fixtures";

type Props = ComponentProps<typeof ChatDetailsPanel>;

function Panel(args: Props) {
	const [page, setPage] = useState(args.page);
	const [scope, setScope] = useState(args.scope);
	const [triggerId, setTriggerId] = useState(args.triggerId);
	return (
		<ChatDetailsPanel
			{...args}
			page={page}
			scope={scope}
			triggerId={triggerId}
			onTrigger={setTriggerId}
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
		triggerId: null,
		onTrigger: fn(),
		onPage: fn(),
		onScope: fn(),
		onOpenTask: fn(),
		onToggleTask: fn(),
		onShowMessage: fn(),
		onSend: fn(),
		onClose: fn(),
	},
	render: (args) => (
		<StoryRouter>
			<StoryCloudTrpcProvider
				answers={{
					"chats.devAutomations.listForChat": () => TRIGGERS,
					"chats.devAutomations.list": () => OWN_TRIGGERS,
					"chats.devAutomations.eventsForChat": () => ({
						events: SUPPORT_EVENTS,
						nextCursor: null,
					}),
					"chats.groupDevPlugins.list": () => GROUP_PLUGINS,
					"chats.devMemory": () => MEMORY,
					"organization.listMembers": () => MEMBERS,
					"plugins.list": () => INSTALLED_PLUGINS,
				}}
			>
				<div className="h-[720px] w-[400px] bg-background">
					<Panel {...args} />
				</div>
			</StoryCloudTrpcProvider>
		</StoryRouter>
	),
} satisfies Meta<typeof ChatDetailsPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

const filterButton = (canvasElement: HTMLElement) =>
	within(canvasElement).getByRole("button", { name: /filter by Dev/i });

const taskRow = (canvasElement: HTMLElement, title: string) =>
	within(canvasElement).getByText(title).closest('[role="button"]');

const menu = () => within(document.body).findByRole("menu");

const noFilter = (canvasElement: HTMLElement) =>
	expect(
		within(canvasElement).queryByRole("button", { name: /filter by Dev/i }),
	).toBeNull();

export const GroupHome: Story = {
	play: async ({ canvasElement }) => {
		await noFilter(canvasElement);
		await expect(
			within(canvasElement).getByRole("button", { name: /^Tasks/ }),
		).toHaveAccessibleName("Tasks 3 open");
		await expect(
			await within(canvasElement).findByRole("button", {
				name: "Triggers 2 active",
			}),
		).toBeVisible();
	},
};

export const FilterOpen: Story = {
	args: { page: "tasks" },
	play: async ({ canvasElement }) => {
		await userEvent.click(filterButton(canvasElement));
		const items = within(await menu()).getAllByRole("menuitemcheckbox");
		await expect(items.map((item) => item.textContent)).toEqual([
			"All Devs",
			"Trip",
			"Scout",
			"Juniper",
		]);
		await expect(items[0]).toHaveAttribute("aria-checked", "true");
	},
};

export const DevPicked: Story = {
	args: { page: "tasks" },
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await userEvent.click(filterButton(canvasElement));
		await userEvent.click(
			within(await menu()).getByRole("menuitemcheckbox", { name: "Trip" }),
		);
		await expect(args.onScope).toHaveBeenLastCalledWith("m-trip");
		await expect(filterButton(canvasElement)).toHaveAccessibleName(
			"Showing Trip, filter by Dev",
		);
		await expect(
			taskRow(canvasElement, "Book the flights to Lisbon"),
		).toHaveTextContent(/Trip$/);
		await expect(
			canvas.queryByText("Find a dinner place for Saturday"),
		).toBeNull();
		const breadcrumb = canvas.getByRole("navigation", { name: "Breadcrumb" });
		await userEvent.click(
			within(breadcrumb).getByRole("button", { name: "Trip" }),
		);
		await noFilter(canvasElement);
		await expect(
			canvas.getByRole("button", { name: /^Tasks/ }),
		).toHaveAccessibleName("Tasks 3 open");
		await userEvent.click(canvas.getByRole("button", { name: /^Tasks/ }));
		await userEvent.click(
			canvas.getByRole("button", { name: "Show all Devs" }),
		);
		await expect(args.onScope).toHaveBeenLastCalledWith(null);
		await expect(
			canvas.getByText("Find a dinner place for Saturday"),
		).toBeVisible();
	},
};

export const HomeIgnoresTheTasksFilter: Story = {
	args: { scope: "m-trip" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await noFilter(canvasElement);
		await expect(
			canvas.getByRole("button", { name: /^Tasks/ }),
		).toHaveAccessibleName("Tasks 3 open");
		await expect(
			canvas.getByRole("button", { name: /^Plugins/ }),
		).toHaveAccessibleName("Plugins 5 in use");
	},
};

export const TasksOfEveryDev: Story = {
	args: { page: "tasks" },
	play: async ({ canvasElement }) => {
		await expect(filterButton(canvasElement)).toHaveAccessibleName(
			"Filter by Dev",
		);
		await expect(
			taskRow(canvasElement, "Find a dinner place for Saturday"),
		).toHaveTextContent(/Scout$/);
		await expect(
			taskRow(canvasElement, "Book the flights to Lisbon"),
		).toHaveTextContent(/Trip$/);
	},
};

export const TasksOfOneDev: Story = {
	args: { page: "tasks", scope: "m-scout" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(filterButton(canvasElement)).toHaveAccessibleName(
			"Showing Scout, filter by Dev",
		);
		await expect(
			taskRow(canvasElement, "Find a dinner place for Saturday"),
		).toHaveTextContent(/Scout$/);
		await expect(canvas.queryByText("Book the flights to Lisbon")).toBeNull();
	},
};

export const NoTasksForThePickedDev: Story = {
	args: { page: "tasks", scope: "m-me" },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText(
				"Ask Juniper in the chat, and it adds them here.",
			),
		).toBeVisible();
	},
};

export const DirectHome: Story = {
	args: { chat: DIRECT, title: "Juniper" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await noFilter(canvasElement);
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
			taskRow(canvasElement, "Find a dinner place for Saturday"),
		).toHaveTextContent(/Scout$/);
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

export const Triggers: Story = {
	args: { page: "triggers" },
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(await canvas.findByText("Watch #support")).toBeVisible();
		await userEvent.click(filterButton(canvasElement));
		await userEvent.click(
			within(await menu()).getByRole("menuitemcheckbox", { name: "Trip" }),
		);
		await expect(args.onScope).toHaveBeenLastCalledWith("m-trip");
		await expect(canvas.queryByText("Watch #support")).toBeNull();
		await expect(
			canvas.getByText("Tell the group about new flight deals"),
		).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: /^Task updates/ }),
		).toHaveAccessibleName("Task updates 1 today Comments on tasks");
	},
};

export const TellTheDevToChangeATriggerInAGroup: Story = {
	args: { page: "triggers" },
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole("button", { name: /^Watch #support/ }),
		);
		await userEvent.type(
			canvas.getByRole("textbox", {
				name: "Tell Juniper to change this trigger",
			}),
			"Only on weekdays{Enter}",
		);
		await expect(args.onSend).toHaveBeenCalledWith(
			"<@dev:m-me> Trigger “Watch #support”: Only on weekdays",
		);
		await userEvent.click(canvas.getByRole("button", { name: "Triggers" }));
		await expect(
			canvas.getByRole("button", { name: /^Morning summary/ }),
		).toBeVisible();
	},
};

export const TaskUpdatesOfEveryDev: Story = {
	args: { page: "triggers" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole("button", { name: /^Task updates/ }),
		);
		await expect(canvas.getByText("3 today")).toBeVisible();
		await expect(
			await canvas.findByText(/^Working on it · Priya · Juniper/),
		).toBeVisible();
	},
};

export const Plugins: Story = {
	args: { chat: DIRECT, title: "Juniper", page: "plugins" },
};

export const PluginsOfEveryDev: Story = {
	args: { page: "plugins" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await noFilter(canvasElement);
		await expect(
			canvas.getAllByRole("heading", { level: 3 }).map((h) => h.textContent),
		).toEqual(["Juniper", "Trip", "Scout"]);
		const section = (name: string) =>
			within(canvas.getByRole("region", { name }));
		await expect(
			await section("Juniper").findByRole("switch", { name: /Gmail/ }),
		).toBeChecked();
		const notion = section("Trip").getByRole("switch", {
			name: /Notion.*Priya's/,
		});
		await expect(notion).toBeChecked();
		await expect(
			section("Scout").getByRole("switch", { name: /Notion/ }),
		).not.toBeChecked();
	},
};

export const PluginsIgnoreTheTasksFilter: Story = {
	args: { page: "plugins", scope: "m-me" },
	play: async ({ canvasElement }) => {
		await noFilter(canvasElement);
		await expect(
			within(canvasElement)
				.getAllByRole("heading", { level: 3 })
				.map((h) => h.textContent),
		).toEqual(["Juniper", "Trip", "Scout"]);
	},
};

export const Memory: Story = {
	args: { page: "memory", scope: "m-trip" },
	play: async ({ canvasElement }) => {
		await noFilter(canvasElement);
		await expect(
			within(canvasElement).getAllByRole("heading", { level: 3 }).length,
		).toBeGreaterThan(1);
	},
};

export const People: Story = {
	args: { page: "people" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await noFilter(canvasElement);
		await expect(await canvas.findByText("Mateo Alvarez")).toBeVisible();
		await expect(canvas.queryAllByText("Priya")).toHaveLength(1);
	},
};
