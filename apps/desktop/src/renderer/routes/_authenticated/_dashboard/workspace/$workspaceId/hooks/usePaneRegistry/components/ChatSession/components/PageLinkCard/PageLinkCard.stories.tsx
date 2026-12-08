import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import {
	ChatPaneActionsProvider,
	type OpenPage,
} from "../../providers/ChatPaneActionsProvider";
import {
	freezeTime,
	paneOf,
	type StoryAnswers,
	StoryTrpc,
} from "../../utils/chatStoryKit";
import { PAGE } from "./fixtures";
import { PageLinkCard } from "./PageLinkCard";

const PAGE_URL = "https://app.example.com/page/relay-reconnect-plan";
const openPage = fn<OpenPage>();

function withCloud(answers: StoryAnswers, canOpen = true) {
	return (Story: () => React.JSX.Element) => (
		<ChatPaneActionsProvider openPage={canOpen ? openPage : undefined}>
			<StoryTrpc cloud={answers}>
				<Story />
			</StoryTrpc>
		</ChatPaneActionsProvider>
	);
}

const readable = () => ({
	status: "readable",
	preview: {
		id: "page-1",
		slug: "relay-reconnect-plan",
		url: PAGE_URL,
		createdBy: null,
		...PAGE,
	},
});

const meta = {
	component: PageLinkCard,
	decorators: [paneOf(560)],
	beforeEach: () => freezeTime(new Date("2026-12-04T20:00:00.000Z")),
	args: { slug: "relay-reconnect-plan", url: PAGE_URL },
} satisfies Meta<typeof PageLinkCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Readable: Story = {
	decorators: [withCloud({ "page.preview": readable })],
	play: async ({ canvasElement }) => {
		openPage.mockClear();
		await userEvent.click(await within(canvasElement).findByRole("button"));
		await expect(openPage).toHaveBeenCalledWith(PAGE_URL, expect.anything());
	},
};

/** The lookup is in flight: the link stays as it was, with no card. */
export const Loading: Story = {
	decorators: [withCloud({})],
};

/** No card for a page the reader cannot open. */
export const NoAccess: Story = {
	decorators: [withCloud({ "page.preview": () => ({ status: "needs_user" }) })],
};

export const Missing: Story = {
	decorators: [withCloud({ "page.preview": () => ({ status: "missing" }) })],
};

export const LookupFails: Story = {
	decorators: [
		withCloud({
			"page.preview": () => {
				throw new Error("page lookup failed");
			},
		}),
	],
};

/** A chat with no workspace to open pages in never asks and shows no card. */
export const NoWorkspace: Story = {
	decorators: [withCloud({ "page.preview": readable }, false)],
};
