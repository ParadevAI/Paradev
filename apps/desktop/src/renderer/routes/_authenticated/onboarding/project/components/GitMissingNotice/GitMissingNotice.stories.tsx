import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { StoryElectronTrpcProvider } from "renderer/lib/storybook/StoryElectronTrpcProvider";
import { stopsAnimationUnderReducedMotion } from "renderer/lib/storybook/stopsAnimationUnderReducedMotion";
import { expect, userEvent, within } from "storybook/test";
import { GitMissingNotice } from "./GitMissingNotice";

const meta = {
	component: GitMissingNotice,
	decorators: [
		(Story) => (
			<div className="w-[680px]">
				<Story />
			</div>
		),
	],
	args: {
		needsCommandLineTools: true,
		installerRunning: false,
		error: null,
	},
} satisfies Meta<typeof GitMissingNotice>;

export default meta;
type Story = StoryObj<typeof meta>;

const clickInstall = async (canvasElement: HTMLElement) => {
	await userEvent.click(
		within(canvasElement).getByRole("button", {
			name: "Install Command Line Tools",
		}),
	);
};

export const GitNotInstalled: Story = {
	args: { needsCommandLineTools: false },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText("Install Git, then come back."),
		).toBeVisible();
		await expect(canvas.getByRole("button", { name: "Get Git" })).toBeEnabled();
	},
};

export const DetectionError: Story = {
	args: {
		needsCommandLineTools: false,
		error:
			"git --version failed: spawn /usr/local/bin/git EACCES. Check that Git can run from a terminal.",
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText(/spawn \/usr\/local\/bin\/git EACCES/),
		).toBeVisible();
		await expect(canvas.queryByRole("button")).toBeNull();
	},
};

export const NeedsCommandLineTools: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText("On a Mac, Git comes with Apple's Command Line Tools."),
		).toBeVisible();
		await clickInstall(canvasElement);
		const install = canvas.getByRole("button", {
			name: "Install Command Line Tools",
		});
		await expect(install).toBeDisabled();
		await expect(install).toHaveAttribute("aria-busy", "true");
		await expect(
			within(install).getByRole("status", { hidden: true }),
		).toBeInTheDocument();
	},
};

export const MountedWhileInstallerOpen: Story = {
	args: { installerRunning: true },
	play: async ({ canvasElement }) => {
		const install = within(canvasElement).getByRole("button", {
			name: "Install Command Line Tools",
		});
		await expect(install).toHaveAttribute("aria-busy", "true");
		await expect(
			within(install).getByRole("status", { hidden: true }),
		).toBeInTheDocument();
	},
};

export const InstallerOpen: Story = {
	args: { installerRunning: true },
	decorators: [
		(Story) => (
			<StoryElectronTrpcProvider
				answers={{
					"system.installCommandLineTools": () => ({ status: "requested" }),
				}}
			>
				<Story />
			</StoryElectronTrpcProvider>
		),
	],
	play: async ({ canvasElement }) => {
		await clickInstall(canvasElement);
		const canvas = within(canvasElement);
		const show = await canvas.findByRole("button", {
			name: "Show Apple's installer",
		});
		await expect(show).toBeEnabled();
		const spinner = within(show).getByRole("status", { hidden: true });
		await expect(stopsAnimationUnderReducedMotion(spinner)).toBe(true);
		await expect(
			canvas.getByText(/In Apple's window, click Install/),
		).toBeVisible();
	},
};

function InstallerClosesAfterOpening() {
	const [installerRunning, setInstallerRunning] = useState(true);
	return (
		<StoryElectronTrpcProvider
			answers={{
				"system.installCommandLineTools": () => {
					setInstallerRunning(false);
					return { status: "requested" };
				},
			}}
		>
			<GitMissingNotice
				needsCommandLineTools
				installerRunning={installerRunning}
				error={null}
			/>
		</StoryElectronTrpcProvider>
	);
}

export const InstallerClosed: Story = {
	render: () => <InstallerClosesAfterOpening />,
	play: async ({ canvasElement }) => {
		await clickInstall(canvasElement);
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText(
				"Apple's installer closed before Git was installed.",
			),
		).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Other ways to get Git" }),
		).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Try again" }),
		).toBeEnabled();
	},
};

export const InstallerFailed: Story = {
	decorators: [
		(Story) => (
			<StoryElectronTrpcProvider
				answers={{
					"system.installCommandLineTools": () => {
						throw new Error(
							"Can't install the software because it is not currently available from the Software Update server.",
						);
					},
				}}
			>
				<Story />
			</StoryElectronTrpcProvider>
		),
	],
	play: async ({ canvasElement }) => {
		await clickInstall(canvasElement);
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText(
				"Apple's installer did not open: Can't install the software because it is not currently available from the Software Update server.",
			),
		).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Try again" }),
		).toBeEnabled();
	},
};

/** xcode-select says the tools are installed, but Git is still missing. */
export const ToolsInstalledGitNotFound: Story = {
	decorators: [
		(Story) => (
			<StoryElectronTrpcProvider
				answers={{
					"system.installCommandLineTools": () => ({
						status: "already-installed",
					}),
					"system.detectGit": () => ({ installed: false }),
				}}
			>
				<Story />
			</StoryElectronTrpcProvider>
		),
	],
	play: async ({ canvasElement }) => {
		await clickInstall(canvasElement);
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText(
				"Apple says the tools are installed, but Paradev can't find Git.",
			),
		).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Other ways to get Git" }),
		).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Try again" }),
		).toBeEnabled();
	},
};
