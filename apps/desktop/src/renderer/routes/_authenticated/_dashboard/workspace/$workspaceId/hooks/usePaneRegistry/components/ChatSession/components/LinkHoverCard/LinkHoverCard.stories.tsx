import type { Meta, StoryObj } from "@storybook/react-vite";
import { env } from "renderer/env.renderer";
import { expect, waitFor, within } from "storybook/test";
import { ChatPaneActionsProvider } from "../../providers/ChatPaneActionsProvider";
import { freezeTime, StoryTrpc } from "../../utils/chatStoryKit";
import { LinkHoverCard } from "./LinkHoverCard";

const WEB = env.NEXT_PUBLIC_WEB_URL.replace(/\/$/, "");

const meta = {
	component: LinkHoverCard,
	decorators: [
		(Story) => (
			<p className="pt-72 font-sans text-sm">
				See <Story /> for the details.
			</p>
		),
		(Story) => (
			<ChatPaneActionsProvider workspaceId="ws-relay">
				<StoryTrpc
					cloud={{
						"plugins.slackLinkPreview": () => ({
							status: "ready",
							title: "Release desk in #desktop",
							description: "The canary is out.",
						}),
					}}
					workspace={{
						"linkPreview.get": () => ({
							title: "Reconnect backoff in the relay",
							description: "How the relay and the desktop app agree on delays.",
							iconDataUrl: null,
							image: null,
						}),
						"github.getWorkItem": () => ({
							title: "Keep the reconnect attempt count across close events",
							state: "merged",
							draft: false,
							stateReason: null,
							summary: "",
							author: null,
							baseRefName: "main",
							headRefName: "fix/relay-backoff",
							labels: [],
							assignees: [],
							updatedAt: "2026-12-04T18:00:00.000Z",
						}),
					}}
				>
					<Story />
				</StoryTrpc>
			</ChatPaneActionsProvider>
		),
	],
	beforeEach: () => freezeTime(new Date("2026-12-04T20:00:00.000Z")),
	args: {
		link: "https://docs.example.com/relay/backoff",
		children: (
			<a className="text-link underline" href="#link">
				this link
			</a>
		),
	},
} satisfies Meta<typeof LinkHoverCard>;

export default meta;
type Story = StoryObj<typeof meta>;

async function hoverHeading(canvasElement: HTMLElement, name: string) {
	within(canvasElement).getByRole("link").focus();
	const heading = await within(document.body).findByText(name, undefined, {
		timeout: 3000,
	});
	await waitFor(() => expect(heading).toBeVisible());
}

export const WebPage: Story = {
	play: ({ canvasElement }) =>
		hoverHeading(canvasElement, "Reconnect backoff in the relay"),
};

export const PullRequest: Story = {
	args: { link: "https://github.com/example-org/relay/pull/482" },
	play: ({ canvasElement }) =>
		hoverHeading(
			canvasElement,
			"Keep the reconnect attempt count across close events",
		),
};

export const SlackMessage: Story = {
	args: {
		link: "https://example.slack.com/archives/C0123ABCD/p1733338800000100",
	},
	play: ({ canvasElement }) =>
		hoverHeading(canvasElement, "Release desk in #desktop"),
};

export const AppLinkHasNoCard: Story = {
	args: { link: `${WEB}/tasks/REL-482` },
};
