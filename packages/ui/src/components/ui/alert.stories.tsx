import type { Meta, StoryObj } from "@storybook/react-vite";
import { CircleAlertIcon, InfoIcon, TriangleAlertIcon } from "lucide-react";
import { fn } from "storybook/test";
import { Alert, AlertDescription, AlertTitle } from "./alert";
import { Button } from "./button";

const meta = {
	title: "UI/Alert",
	component: Alert,
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-foreground">
				<div className="w-[32rem]">
					<Story />
				</div>
			</div>
		),
	],
	args: {
		children: (
			<>
				<InfoIcon />
				<AlertTitle>A new version is ready</AlertTitle>
				<AlertDescription>
					Restart the app to update. Running agents keep working during the
					restart.
				</AlertDescription>
			</>
		),
	},
} satisfies Meta<typeof Alert>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Destructive: Story = {
	args: {
		variant: "destructive",
		children: (
			<>
				<CircleAlertIcon />
				<AlertTitle>The setup script failed</AlertTitle>
				<AlertDescription>
					<p>
						`bun install` exited with code 1 in workspace fix-login-redirect.
					</p>
					<ul className="list-inside list-disc">
						<li>Check that the lockfile is committed.</li>
						<li>Run the script again from the workspace menu.</li>
					</ul>
				</AlertDescription>
			</>
		),
	},
};

export const Warning: Story = {
	args: {
		variant: "warning",
		children: (
			<>
				<TriangleAlertIcon />
				<AlertTitle>You have used 90% of your cloud credits</AlertTitle>
				<AlertDescription>
					Cloud workspaces stop when the credits run out on 21 October.
				</AlertDescription>
			</>
		),
	},
};

export const TitleOnly: Story = {
	args: {
		children: (
			<>
				<InfoIcon />
				<AlertTitle>This workspace is archived and read-only.</AlertTitle>
			</>
		),
	},
};

export const WithoutIcon: Story = {
	args: {
		children: (
			<>
				<AlertTitle>GitHub is not connected</AlertTitle>
				<AlertDescription>
					Connect GitHub so agents can open pull requests for this project.
				</AlertDescription>
			</>
		),
	},
};

export const WithAction: Story = {
	args: {
		variant: "warning",
		children: (
			<>
				<TriangleAlertIcon />
				<AlertTitle>The host on dana-macbook is out of date</AlertTitle>
				<AlertDescription>
					<p>
						New workspaces cannot start on this machine until the host is
						updated to 1.42.0.
					</p>
					<Button size="xs" variant="outline" className="mt-1" onClick={fn()}>
						Update host
					</Button>
				</AlertDescription>
			</>
		),
	},
};

export const LongTitle: Story = {
	args: {
		variant: "destructive",
		children: (
			<>
				<CircleAlertIcon />
				<AlertTitle>
					Could not push branch
					fix-terminal-scroll-position-after-resize-2c0494a6 to origin because
					the remote rejected the update
				</AlertTitle>
				<AlertDescription>
					The title stays on one line and is cut off.
				</AlertDescription>
			</>
		),
	},
};
