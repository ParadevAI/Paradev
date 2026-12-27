import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import {
	EMPTY_VIEW_FILTERS,
	MAX_SAVED_VIEWS,
	useWorkspacesFilterStore as store,
} from "../../stores/workspacesFilterStore";
import { WorkspacesHeader } from "./WorkspacesHeader";

const meta = {
	component: WorkspacesHeader,
	args: {
		hostOptions: [
			{ hostId: "local", hostName: "Studio", isOnline: true, isLocal: true },
			{
				hostId: "remote",
				hostName: "Remote Mac",
				isOnline: false,
				isLocal: false,
			},
		],
		creatorOptions: [
			{
				userId: "lee",
				name: "Lee Kim",
				image: null,
				isCurrentUser: false,
				count: 3,
			},
		],
		projectOptions: [
			{ projectId: "desktop", projectName: "Desktop", iconUrl: null, count: 2 },
		],
		hostsById: new Map(),
		projectsById: new Map(),
		cloudEnabled: true,
		onCreate: fn(),
	},
	beforeEach: () => {
		const reset = () => store.setState(store.getInitialState());
		reset();
		return reset;
	},
} satisfies Meta<typeof WorkspacesHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SearchAndCreate: Story = {
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		const input = canvas.getByRole("textbox", { name: "Search workspaces" });
		await userEvent.type(input, "sidebar");
		await userEvent.click(canvas.getByRole("tab", { name: "Working" }));
		await expect(input).toHaveValue("sidebar");
		await expect(canvas.getByText("Status is Working")).toBeVisible();
		await userEvent.click(input);
		await userEvent.keyboard("{Escape}");
		await expect(input).toHaveValue("");
		await userEvent.click(
			canvas.getByRole("button", { name: "Create workspace" }),
		);
		await expect(args.onCreate).toHaveBeenCalledOnce();
	},
};

export const NeedsMe: Story = {
	beforeEach: () => {
		store.getState().applyView("needs-me");
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getAllByRole("button", { name: "Remove filter" })[0],
		);
		await expect(canvas.queryByText("Status is Needs attention")).toBeNull();
		await userEvent.click(canvas.getByRole("button", { name: "Reset" }));
		await expect(canvas.getByText("Status is Needs attention")).toBeVisible();
		await expect(canvas.getByText("Status is Finished · unread")).toBeVisible();
	},
};

export const LocalOnly: Story = {
	args: { cloudEnabled: false },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.queryByRole("tab", { name: "Cloud" })).toBeNull();
		await userEvent.click(canvas.getByRole("tab", { name: "All" }));
		await userEvent.keyboard("{ArrowLeft}{Enter}");
		await expect(
			canvas.getByRole("tab", { name: "Archived", selected: true }),
		).toHaveFocus();
		await expect(
			canvas.queryByRole("button", { name: "Display options" }),
		).toBeNull();
		await userEvent.keyboard("{Home}{ArrowRight}{ArrowRight}{Enter}");
		await expect(
			canvas.getByRole("tab", { name: "Working", selected: true }),
		).toHaveFocus();
	},
};

export const Board: Story = {
	play: async ({ canvasElement }) => {
		const display = within(canvasElement).getByRole("button", {
			name: "Display options",
		});
		const body = within(document.body);
		await userEvent.click(display);
		await userEvent.click(
			await body.findByRole("menuitemradio", { name: "Board" }),
		);
		await waitFor(() => expect(body.queryByRole("menu")).toBeNull());
		await userEvent.click(display);
		await waitFor(() =>
			expect(
				body.getByRole("menuitemradio", { name: "Board", checked: true }),
			).toBeVisible(),
		);
		await expect(body.queryByText("Grouping")).toBeNull();
		await userEvent.click(body.getByRole("menuitemradio", { name: "Name" }));
		await waitFor(() => expect(body.queryByRole("menu")).toBeNull());
		await userEvent.click(display);
		await waitFor(() =>
			expect(
				body.getByRole("menuitemradio", { name: "Name", checked: true }),
			).toBeVisible(),
		);
	},
};

export const SaveAndDelete: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement),
			body = within(document.body);
		await userEvent.click(canvas.getByRole("tab", { name: "Cloud" }));
		await userEvent.click(canvas.getByRole("button", { name: "New view" }));
		await userEvent.type(
			await body.findByRole("textbox", { name: "View name" }),
			"My reviews{Enter}",
		);
		await expect(
			await canvas.findByRole("tab", { name: "My reviews", selected: true }),
		).toBeVisible();
		await expect(canvas.getByText("Host is Cloud")).toBeVisible();
		await userEvent.click(
			canvas.getByRole("button", { name: "Delete view My reviews" }),
		);
		await userEvent.click(await body.findByRole("button", { name: "Delete" }));
		await waitFor(() => expect(body.queryByRole("alertdialog")).toBeNull());
		await expect(
			canvas.getByRole("tab", { name: "All", selected: true }),
		).toBeVisible();
		await expect(canvas.queryByRole("tab", { name: "My reviews" })).toBeNull();
	},
};

export const NarrowSavedViews: Story = {
	beforeEach: () => {
		store.setState({
			savedViews: Array.from({ length: MAX_SAVED_VIEWS }, (_, i) => ({
				id: `view-${i}`,
				name: `My saved view ${i}`,
				filters: EMPTY_VIEW_FILTERS,
			})),
			activeViewId: "view-15",
		});
	},
	decorators: [
		(Story) => (
			<div className="w-80">
				<Story />
			</div>
		),
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const tab = canvas
			.getByRole("tab", { selected: true })
			.getBoundingClientRect();
		const list = canvas.getByRole("tablist").getBoundingClientRect();
		await expect(tab.left).toBeGreaterThanOrEqual(list.left - 1);
		await expect(tab.right).toBeLessThanOrEqual(list.right + 1);
		await expect(
			canvas.getByRole("button", { name: "New view" }),
		).toBeDisabled();
		await expect(canvas.getByRole("textbox").clientWidth).toBeGreaterThan(0);
		await expect(
			canvas
				.getByRole("button", { name: "Create workspace" })
				.getBoundingClientRect().right,
		).toBeLessThanOrEqual(
			canvas.getByRole("banner").getBoundingClientRect().right,
		);
	},
};

export const StaleSelections: Story = {
	beforeEach: () => {
		store.setState({
			projectFilters: ["desktop", "removed", "__sessions__"],
			whereFilter: "remote",
			creatorFilters: ["lee", "removed"],
			statusFilters: ["review"],
		});
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Project is Unknown project")).toBeVisible();
		await expect(canvas.getByText("Creator is Unknown person")).toBeVisible();
		await expect(canvas.getByText("Project is Sessions")).toBeVisible();
		await userEvent.click(canvas.getByRole("button", { name: "Clear" }));
		await expect(
			canvas.queryAllByRole("button", { name: "Remove filter" }),
		).toHaveLength(0);
	},
};
