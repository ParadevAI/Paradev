import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";
import {
	type StoryAnswers,
	StoryTrpc,
	withAppTheme,
} from "../../../../utils/chatStoryKit";
import { UNBROKEN } from "../WebsitePreviewCard/fixtures";
import { SlackHoverCard } from "./SlackHoverCard";

const MESSAGE_URL =
	"https://example.slack.com/archives/C0123ABCD/p1733338800000100";

function withCloud(answers: StoryAnswers) {
	return (Story: () => React.JSX.Element) => (
		<StoryTrpc cloud={answers}>
			<Story />
		</StoryTrpc>
	);
}

const meta = {
	component: SlackHoverCard,
	decorators: [
		(Story) => (
			<p className="pt-64 font-sans text-sm">
				The report is in <Story /> from this morning.
			</p>
		),
		withAppTheme,
	],
	args: {
		url: MESSAGE_URL,
		children: (
			<a className="text-link underline" href="#slack">
				this Slack thread
			</a>
		),
	},
} satisfies Meta<typeof SlackHoverCard>;

export default meta;
type Story = StoryObj<typeof meta>;

async function openCard(canvasElement: HTMLElement) {
	within(canvasElement).getByRole("link").focus();
	const host = await within(document.body).findByText("example.slack.com");
	await waitFor(() => expect(host).toBeVisible());
}

export const Message: Story = {
	decorators: [
		withCloud({
			"plugins.slackLinkPreview": () => ({
				status: "ready",
				title: "Release desk in #desktop",
				description:
					"The canary is out. Please try the relay fix and report any reconnect loop here.",
			}),
		}),
	],
	play: async ({ canvasElement }) => {
		await openCard(canvasElement);
		await expect(
			await within(document.body).findByRole("heading", {
				name: "Release desk in #desktop",
			}),
		).toBeVisible();
	},
};

export const Loading: Story = {
	decorators: [withCloud({})],
	play: async ({ canvasElement }) => {
		await openCard(canvasElement);
		await expect(within(document.body).getByRole("status")).toBeVisible();
	},
};

export const NotConnected: Story = {
	decorators: [
		withCloud({
			"plugins.slackLinkPreview": () => ({ status: "unavailable" }),
		}),
	],
	play: async ({ canvasElement }) => {
		await openCard(canvasElement);
		await waitFor(() =>
			expect(within(document.body).queryByRole("status")).toBeNull(),
		);
	},
};

export const LongMessage: Story = {
	decorators: [
		withCloud({
			"plugins.slackLinkPreview": () => ({
				status: "ready",
				title: `${UNBROKEN} in #desktop`,
				description: `${UNBROKEN} ${"The canary is out and the relay fix is in it. ".repeat(6)}`,
			}),
		}),
	],
	play: async ({ canvasElement }) => {
		await openCard(canvasElement);
	},
};
