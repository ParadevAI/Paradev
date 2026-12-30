import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { getRepositoryScope } from "../../utils/getRepositoryScope";
import { PullRequestsTopBar } from "./PullRequestsTopBar";

const hostProjects = [
	{ id: "api", name: "API", repoOwner: "Acme" },
	{ id: "docs", name: "Docs", repoOwner: "Other" },
].map((project) => ({
	...project,
	projectKey: project.id,
	repoName: project.id,
	repoUrl: null,
	icon: "none",
	color: null,
	hostIds: ["local"],
	hostReachable: true,
	createdAt: 1,
	updatedAt: 1,
}));

const meta = {
	component: PullRequestsTopBar,
	decorators: [
		(Story) => (
			<div className="w-[420px]">
				<Story />
			</div>
		),
	],
	args: {
		searchQuery: "",
		onSearchChange: fn(),
		hostProjects,
		areProjectsReady: true,
		projectFilters: [],
		orgFilter: null,
		organizations: ["Acme", "Other"],
		allowedProjectIds: getRepositoryScope(hostProjects, null).projectIds,
		onOrgFilterChange: fn(),
		onProjectFiltersChange: fn(),
		projectTargets: [],
		authorFilter: null,
		onAuthorFilterChange: fn(),
		reviewerFilter: null,
		onReviewerFilterChange: fn(),
		reviewFilter: null,
		onReviewFilterChange: fn(),
		stateFilter: "all",
		onStateFilterChange: fn(),
		resultCount: 12,
		isRefreshing: false,
		onRefresh: fn(),
	},
} satisfies Meta<typeof PullRequestsTopBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const All: Story = {};

const organization = {
	orgFilter: "Acme",
	allowedProjectIds: getRepositoryScope(hostProjects, "Acme").projectIds,
};

export const OpenByOrganization: Story = {
	args: { ...organization, stateFilter: "open" },
	play: async ({ canvasElement, args }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Filters, 1 active" }),
		);
		const page = within(document.body);
		await userEvent.click(
			await page.findByRole("button", {
				name: "Repositories: All repositories",
			}),
		);
		const api = await page.findByRole("option", { name: /API/ });
		await expect(page.queryByRole("option", { name: /Docs/ })).toBeNull();
		await userEvent.click(api);
		await expect(args.onProjectFiltersChange).toHaveBeenCalledWith(["api"]);
	},
};

export const MergedByOrganizationAndRepository: Story = {
	args: { ...organization, stateFilter: "merged", projectFilters: ["api"] },
	play: async ({ canvasElement, args }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Filters, 2 active" }),
		);
		const page = within(document.body);
		await expect(
			await page.findByRole("button", { name: "Repositories: API" }),
		).toBeInTheDocument();
		await userEvent.click(
			await page.findByRole("button", { name: "Organization Acme" }),
		);
		await userEvent.click(
			await page.findByRole("option", { name: "All organizations" }),
		);
		await expect(args.onOrgFilterChange).toHaveBeenCalledWith(null);
	},
};
