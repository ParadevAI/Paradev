import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { Progress } from "./progress";
import { SidebarCard } from "./sidebar-card";

const artwork = `data:image/svg+xml,${encodeURIComponent(
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4f46e5"/><stop offset="1" stop-color="#db2777"/></linearGradient></defs><rect width="320" height="200" fill="url(#g)"/><rect x="40" y="36" width="240" height="96" rx="10" fill="#0b0b0f" opacity=".7"/><rect x="56" y="54" width="120" height="8" rx="4" fill="#fff" opacity=".8"/><rect x="56" y="72" width="180" height="8" rx="4" fill="#fff" opacity=".4"/><rect x="56" y="90" width="150" height="8" rx="4" fill="#fff" opacity=".4"/></svg>',
)}`;

const meta = {
	title: "UI/SidebarCard",
	component: SidebarCard,
	args: {
		title: "Cloud workspaces",
		description:
			"Run agents on hosted machines that keep going when you leave.",
	},
	decorators: [
		(Story) => (
			<div className="w-72 bg-background p-4 text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof SidebarCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const TitleOnly: Story = {
	args: { title: "Update ready to install", description: undefined },
};

export const WithDescription: Story = {};

export const WithBadge: Story = { args: { badge: "New" } };

export const Warning: Story = {
	args: {
		badge: "Usage",
		tone: "warning",
		title: "90% of cloud credits used",
		description: "Workspaces stop at the limit. Credits reset on Jan 1.",
		actionLabel: "Add credits",
		onAction: fn(),
	},
};

export const WithActionAndDismiss: Story = {
	args: {
		badge: "New",
		actionLabel: "Try it",
		onAction: fn(),
		onDismiss: fn(),
	},
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: "Try it" }));
		await expect(args.onAction).toHaveBeenCalledOnce();
		await userEvent.click(canvas.getByRole("button", { name: "Dismiss" }));
		await expect(args.onDismiss).toHaveBeenCalledOnce();
	},
};

export const Clickable: Story = {
	args: {
		badge: "Changelog",
		title: "Restart and unarchive cloud workspaces",
		description: "Bring a stopped workspace back with its files in place.",
		onClick: fn(),
	},
	play: async ({ args, canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: args.title }),
		);
		await expect(args.onClick).toHaveBeenCalledOnce();
	},
};

export const WithChildren: Story = {
	args: {
		title: "Setting up paradev",
		description: "Installing dependencies, step 3 of 5.",
		children: (
			<Progress value={60} aria-label="Setup progress" className="mt-3 h-1" />
		),
	},
};

export const WithMedia: Story = {
	args: {
		badge: "New",
		title: "Chat with your agents",
		description: "A chat view for every agent, next to the terminal.",
		media: <img src={artwork} alt="" className="aspect-[16/10] w-full" />,
		onClick: fn(),
		onDismiss: fn(),
	},
};

export const WithMediaAndAction: Story = {
	args: {
		title: "Paradev for iPhone",
		description: "Check on agents and reply from your phone.",
		media: <img src={artwork} alt="" className="aspect-[16/10] w-full" />,
		actionLabel: "Get the app",
		onAction: fn(),
	},
};

export const LongText: Story = {
	args: {
		badge: "Maintenance",
		title:
			"Cloud workspaces in the Frankfurt region restart on Saturday at 02:00 UTC",
		description:
			"Running agents stop for about five minutes. Uncommitted files stay in place, and each workspace starts again without any action from you.",
		onDismiss: fn(),
	},
};
