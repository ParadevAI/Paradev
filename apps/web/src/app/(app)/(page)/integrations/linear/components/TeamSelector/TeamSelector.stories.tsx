import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { webParameters } from "@/lib/storybook/story-context";
import { PENDING, trpcError } from "@/lib/storybook/trpc-react";
import { TeamSelector } from "./TeamSelector";

const TEAMS = [
	{ id: "team_eng", name: "Engineering", key: "ENG" },
	{ id: "team_design", name: "Design", key: "DES" },
	{ id: "team_growth", name: "Growth", key: "GRO" },
];

const CONNECTION = {
	externalOrgName: "Northwind Labs",
	config: { provider: "linear", newTasksTeamId: "team_eng" },
};

const meta = {
	title: "Integrations/Linear/Team selector",
	component: TeamSelector,
	args: { organizationId: "org_northwind" },
	decorators: [
		(Story) => (
			<div className="p-6">
				<Story />
			</div>
		),
	],
	parameters: webParameters({
		trpc: {
			"integration.linear.getTeams": TEAMS,
			"integration.linear.getConnection": CONNECTION,
		},
	}),
} satisfies Meta<typeof TeamSelector>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Selected: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByRole("combobox"),
		).toHaveTextContent("Engineering");
	},
};

export const NoTeamChosen: Story = {
	parameters: webParameters({
		trpc: {
			"integration.linear.getTeams": TEAMS,
			"integration.linear.getConnection": { ...CONNECTION, config: null },
		},
	}),
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByRole("combobox"),
		).toHaveTextContent("Select a team");
	},
};

export const Loading: Story = {
	parameters: webParameters({
		trpc: {
			"integration.linear.getTeams": PENDING,
			"integration.linear.getConnection": PENDING,
		},
	}),
	play: async ({ canvasElement }) => {
		await expect(
			canvasElement.querySelector('[data-slot="skeleton"]'),
		).toBeInTheDocument();
	},
};

export const NoTeams: Story = {
	parameters: webParameters({
		trpc: {
			"integration.linear.getTeams": [],
			"integration.linear.getConnection": CONNECTION,
		},
	}),
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByText(
				"No teams found in your Linear workspace.",
			),
		).toBeVisible();
	},
};

export const Open: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.click(await within(canvasElement).findByRole("combobox"));
		await waitFor(() =>
			expect(within(document.body).getByRole("listbox")).toBeVisible(),
		);
		await expect(
			within(document.body).getByRole("option", { name: "Growth" }),
		).toBeVisible();
	},
};

export const UpdateFailed: Story = {
	parameters: webParameters({
		trpc: {
			"integration.linear.getTeams": TEAMS,
			"integration.linear.getConnection": CONNECTION,
			"integration.linear.updateConfig": trpcError("Linear is unavailable"),
		},
	}),
	play: async ({ canvasElement }) => {
		await userEvent.click(await within(canvasElement).findByRole("combobox"));
		await userEvent.click(
			await within(document.body).findByRole("option", { name: "Design" }),
		);
		await waitFor(() =>
			expect(
				within(document.body).getByText(
					"Failed to update team. Please try again.",
				),
			).toBeVisible(),
		);
	},
};
