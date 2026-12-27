import type { Meta, StoryObj } from "@storybook/react-vite";
import { expectSoundLayout } from "renderer/lib/storybook/layoutChecks";
import { expect, within } from "storybook/test";
import { RepositorySection } from "./RepositorySection";

const meta = {
	component: RepositorySection,
	args: { repoUrl: "https://github.com/acme/web" },
} satisfies Meta<typeof RepositorySection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const GithubRemote: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", { name: "Open in GitHub" }),
		).toBeVisible();
	},
};

export const OtherRemote: Story = {
	args: { repoUrl: "git@gitlab.example.com:acme/web.git" },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).queryByRole("button", { name: "Open in GitHub" }),
		).toBeNull();
	},
};

export const NoRemote: Story = {
	args: { repoUrl: null },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByPlaceholderText("No git remote detected"),
		).toHaveValue("");
	},
};

export const NarrowWithLongUrl: Story = {
	args: {
		repoUrl:
			"https://github.com/acme-platform-infrastructure/customer-analytics-warehouse-nightly-backfills",
	},
	decorators: [
		(Story) => (
			<div className="w-64">
				<Story />
			</div>
		),
	],
	play: async ({ canvasElement }) => {
		const frame = canvasElement.querySelector(".w-64");
		if (!frame) throw new Error("Expected the frame");
		const button = within(canvasElement).getByRole("button", {
			name: "Open in GitHub",
		});
		await expect(button.getBoundingClientRect().right).toBeLessThanOrEqual(
			frame.getBoundingClientRect().right,
		);
		expectSoundLayout(frame);
	},
};
