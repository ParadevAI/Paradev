import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { ProjectFilter } from "./ProjectFilter";

const meta = {
	component: ProjectFilter,
	args: {
		hostProjects: [
			{ projectKey: "api", name: "API", icon: "none", repoOwner: "Acme" },
			{ projectKey: "web", name: "Web", icon: "none", repoOwner: "Acme" },
			{ projectKey: "docs", name: "Docs", icon: "none", repoOwner: "Other" },
		],
		isReady: true,
		alwaysShowLabel: true,
		value: [],
		onChange: fn(),
	},
} satisfies Meta<typeof ProjectFilter>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Loading: Story = {
	args: { hostProjects: [], isReady: false },
};

export const AllRepositories: Story = {};

export const MultipleRepositories: Story = {
	args: { value: ["api", "web"] },
};

export const RestrictedRepositories: Story = {
	args: { value: ["api"], allowedProjectIds: new Set(["api", "web"]) },
	play: async ({ canvasElement, args }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Repositories: API" }),
		);
		const page = within(document.body);
		const web = await page.findByRole("option", { name: /Web/ });
		await expect(page.queryByRole("option", { name: /Docs/ })).toBeNull();
		await userEvent.click(web);
		await expect(args.onChange).toHaveBeenCalledWith(["api", "web"]);
	},
};

export const NoAllowedRepositories: Story = {
	args: { allowedProjectIds: new Set<string>() },
	play: async ({ canvasElement }) => {
		await userEvent.click(within(canvasElement).getByRole("button"));
		const page = within(document.body);
		await waitFor(() =>
			expect(page.getByText("No projects available.")).toBeVisible(),
		);
	},
};
