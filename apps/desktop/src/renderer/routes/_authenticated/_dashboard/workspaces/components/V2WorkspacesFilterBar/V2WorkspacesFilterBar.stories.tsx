import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { useWorkspacesFilterStore as store } from "../../stores/workspacesFilterStore";
import { V2WorkspacesFilterBar } from "./V2WorkspacesFilterBar";

const meta = {
	component: V2WorkspacesFilterBar,
	args: {
		hostOptions: [],
		creatorOptions: [
			{
				userId: "lee",
				name: "Lee Kim",
				image: null,
				isCurrentUser: false,
				count: 1,
			},
		],
		projectOptions: [
			{ projectId: "desktop", projectName: "Desktop", iconUrl: null, count: 2 },
		],
		hostsById: new Map(),
		projectsById: new Map(),
		cloudEnabled: true,
		archive: {
			period: "day",
			onPeriodChange: fn(),
			onClear: fn(),
			controls: null,
		},
	},
	beforeEach: () => {
		store.getState().applyView("archived");
		return () => store.setState(store.getInitialState());
	},
} satisfies Meta<typeof V2WorkspacesFilterBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Archived: Story = {
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		const body = within(document.body);
		const filter = canvas.getByRole("button", { name: "Add a filter" });
		await userEvent.click(
			canvas.getByRole("button", {
				name: "Remove filter",
				description: "Last 24 hours",
			}),
		);
		await expect(args.archive?.onPeriodChange).toHaveBeenCalledWith("all");
		await userEvent.click(filter);
		await userEvent.hover(
			await body.findByRole("menuitem", { name: "Project" }),
		);
		await userEvent.click(
			await body.findByRole("menuitemcheckbox", { name: "Desktop" }),
		);
		await expect(canvas.getByText("Project is Desktop")).toBeVisible();
		await userEvent.hover(body.getByRole("menuitem", { name: "Creator" }));
		await userEvent.click(
			await body.findByRole("menuitemcheckbox", { name: /Lee Kim/ }),
		);
		await expect(canvas.getByText("Creator is Lee Kim")).toBeVisible();
		await userEvent.hover(body.getByRole("menuitem", { name: "Date range" }));
		await userEvent.click(
			await body.findByRole("menuitemradio", { name: "Last 7 days" }),
		);
		await expect(args.archive?.onPeriodChange).toHaveBeenCalledWith("week");
		await waitFor(() => expect(body.queryByRole("menu")).toBeNull());
		await userEvent.click(canvas.getByRole("button", { name: "Clear" }));
		await expect(args.archive?.onClear).toHaveBeenCalledOnce();
	},
};

export const ArchivedLocalOnly: Story = {
	args: { cloudEnabled: false },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const body = within(document.body);
		await userEvent.click(canvas.getByRole("button", { name: "Add a filter" }));
		await userEvent.hover(await body.findByRole("menuitem", { name: "Host" }));
		await body.findByRole("menuitemradio", { name: "Anywhere" });
		await expect(
			body.queryByRole("menuitemradio", { name: "Cloud" }),
		).toBeNull();
		await userEvent.click(
			body.getByRole("menuitemradio", { name: "Other devices" }),
		);
		await expect(canvas.getByText("Host is Other devices")).toBeVisible();
	},
};
