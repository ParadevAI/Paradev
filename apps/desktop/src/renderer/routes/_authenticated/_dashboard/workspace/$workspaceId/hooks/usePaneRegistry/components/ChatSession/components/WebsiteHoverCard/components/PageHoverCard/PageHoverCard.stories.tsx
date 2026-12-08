import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";
import { type StoryAnswers, StoryTrpc } from "../../../../utils/chatStoryKit";
import { BANNER, ICON } from "../WebsitePreviewCard/fixtures";
import { PageHoverCard } from "./PageHoverCard";

function withHost(answers: StoryAnswers) {
	return (Story: () => React.JSX.Element) => (
		<StoryTrpc workspace={answers}>
			<Story />
		</StoryTrpc>
	);
}

const meta = {
	component: PageHoverCard,
	decorators: [
		(Story) => (
			<p className="pt-72 font-sans text-sm">
				Read <Story /> before you change the timer.
			</p>
		),
	],
	args: {
		url: "https://docs.example.com/relay/backoff",
		workspaceId: "ws-relay",
		children: (
			<a className="text-link underline" href="#backoff">
				the backoff notes
			</a>
		),
	},
} satisfies Meta<typeof PageHoverCard>;

export default meta;
type Story = StoryObj<typeof meta>;

const focusLink = (canvasElement: HTMLElement) =>
	within(canvasElement).getByRole("link").focus();

export const Fetched: Story = {
	decorators: [
		withHost({
			"linkPreview.get": () => ({
				title: "  Reconnect backoff in the relay  ",
				description:
					"How the relay and the desktop app agree on reconnect delays.",
				iconDataUrl: ICON,
				image: BANNER,
			}),
		}),
	],
	play: async ({ canvasElement }) => {
		focusLink(canvasElement);
		const title = await within(document.body).findByRole("heading", {
			name: "Reconnect backoff in the relay",
		});
		await waitFor(() => expect(title).toBeVisible());
	},
};

export const OlderHostWithoutDescription: Story = {
	decorators: [
		withHost({
			"linkPreview.get": () => ({
				title: "Reconnect backoff in the relay",
				iconDataUrl: null,
			}),
		}),
	],
	play: async ({ canvasElement }) => {
		focusLink(canvasElement);
		await within(document.body).findByRole("heading");
	},
};

export const StillLoading: Story = {
	decorators: [withHost({})],
	play: async ({ canvasElement }) => {
		focusLink(canvasElement);
		const status = await within(document.body).findByRole("status", {
			name: "Loading link preview",
		});
		await waitFor(() => expect(status).toBeVisible());
	},
};

export const HostFails: Story = {
	decorators: [
		withHost({
			"linkPreview.get": () => {
				throw new Error("fetch failed");
			},
		}),
	],
	play: async ({ canvasElement }) => {
		focusLink(canvasElement);
		await waitFor(() =>
			expect(within(document.body).getByText("docs.example.com")).toBeVisible(),
		);
		await expect(within(document.body).queryByRole("status")).toBeNull();
	},
};
