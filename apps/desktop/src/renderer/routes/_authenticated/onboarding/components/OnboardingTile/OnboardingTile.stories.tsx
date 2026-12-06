import type { Meta, StoryObj } from "@storybook/react-vite";
import { LuFolderOpen, LuGitBranch } from "react-icons/lu";
import { SiGithub } from "react-icons/si";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { OnboardingTile } from "./OnboardingTile";

const meta = {
	component: OnboardingTile,
	decorators: [
		(Story) => (
			<div className="w-44">
				<Story />
			</div>
		),
	],
	args: {
		icon: <LuFolderOpen />,
		label: "Open a folder",
		onClick: fn(),
	},
} satisfies Meta<typeof OnboardingTile>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ args, canvasElement }) => {
		const tile = within(canvasElement).getByRole("button", {
			name: "Open a folder",
		});
		await expect(tile).toBeEnabled();
		await userEvent.click(tile);
		await expect(args.onClick).toHaveBeenCalledOnce();
	},
};

export const Active: Story = {
	args: { icon: <LuGitBranch />, label: "Clone a repo", active: true },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", { name: "Clone a repo" }),
		).toHaveAttribute("aria-pressed", "true");
	},
};

const connectedStatus = (
	<>
		<span className="size-1.5 rounded-full bg-emerald-500" />
		Connected
	</>
);

export const Connected: Story = {
	args: { icon: <SiGithub />, label: "GitHub CLI", status: connectedStatus },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", { name: /GitHub CLI/ }),
		).toHaveTextContent("Connected");
	},
};

export const NotSignedIn: Story = {
	args: {
		icon: <SiGithub />,
		label: "Sign in to GitHub",
		status: (
			<>
				<span className="size-1.5 rounded-full bg-amber-500" />
				Not signed in
			</>
		),
	},
	play: async ({ args, canvasElement }) => {
		const tile = within(canvasElement).getByRole("button", {
			name: /Sign in to GitHub/,
		});
		await expect(tile).toHaveTextContent("Not signed in");
		await userEvent.click(tile);
		await expect(args.onClick).toHaveBeenCalledOnce();
	},
};

export const Checking: Story = {
	args: {
		icon: <SiGithub />,
		label: "Install GitHub CLI",
		status: "Checking…",
		disabled: true,
	},
	play: async ({ canvasElement }) => {
		const tile = within(canvasElement).getByRole("button", {
			name: /Install GitHub CLI/,
		});
		await expect(tile).toBeDisabled();
		await expect(tile).toHaveTextContent("Checking…");
	},
};

export const DisabledWithReason: Story = {
	args: {
		disabled: true,
		disabledReason: "Install Git first. See the message above.",
	},
	play: async ({ args, canvasElement }) => {
		const tile = within(canvasElement).getByRole("button", {
			name: "Open a folder",
		});
		await expect(tile).toBeDisabled();
		await userEvent.hover(tile.parentElement as HTMLElement);
		await waitFor(() =>
			expect(within(document.body).getByRole("tooltip")).toHaveTextContent(
				args.disabledReason ?? "",
			),
		);
	},
};

export const LongLabel: Story = {
	args: {
		label: "Import every project from your old workspace folder at once",
	},
	play: async ({ canvasElement }) => {
		const label = within(canvasElement).getByText(/^Import every project/);
		await expect(label).toHaveClass("line-clamp-2");
		await expect(label.scrollHeight).toBeGreaterThan(label.clientHeight);
	},
};
