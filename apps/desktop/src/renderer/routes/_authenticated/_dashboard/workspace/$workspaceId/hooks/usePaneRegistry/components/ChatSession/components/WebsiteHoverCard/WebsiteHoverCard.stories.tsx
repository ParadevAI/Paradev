import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	expectInsideBox,
	expectNoSqueezedText,
} from "renderer/lib/storybook/layoutChecks";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { ChatPaneActionsProvider } from "../../providers/ChatPaneActionsProvider";
import { LONG_PATH } from "../Transcript/components/ToolCallRow/fixtures";
import {
	type StoryWorkspaceAnswers,
	StoryWorkspaceTrpcProvider,
} from "../Transcript/fixtureProviders";
import { LONG_TEXT, STORY_WORKSPACE_ID } from "../Transcript/fixtures";
import { WebsiteHoverCard } from "./WebsiteHoverCard";

const PAGE_URL = "https://example.com/design/dark-mode";
const SLACK_URL = "https://acme.slack.com/archives/C024BE91L/p1712345678901234";

function svgDataUrl(width: number, height: number, fill: string): string {
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="${fill}"/><circle cx="${width / 2}" cy="${height / 2}" r="${Math.min(width, height) / 4}" fill="#ffffff" opacity="0.6"/></svg>`;
	return `data:image/svg+xml;base64,${btoa(svg)}`;
}

const PREVIEW = {
	title: "Dark mode: design notes",
	description:
		"How dark surfaces keep the same contrast as light ones, and which tokens change.",
	iconDataUrl: svgDataUrl(32, 32, "#3b82f6"),
	image: {
		dataUrl: svgDataUrl(1200, 630, "#1e293b"),
		width: 1200,
		height: 630,
	},
};

function host(
	answers: StoryWorkspaceAnswers,
	workspaceId = STORY_WORKSPACE_ID,
) {
	return (Story: () => React.JSX.Element) => (
		<StoryWorkspaceTrpcProvider answers={answers}>
			<ChatPaneActionsProvider workspaceId={workspaceId || undefined}>
				<p className="pt-80 text-sm">
					See <Story /> before you change the tokens.
				</p>
			</ChatPaneActionsProvider>
		</StoryWorkspaceTrpcProvider>
	);
}

const meta = {
	component: WebsiteHoverCard,
	decorators: [host({ "linkPreview.get": () => PREVIEW })],
	args: {
		url: PAGE_URL,
		children: (
			<a className="text-primary underline" href={PAGE_URL}>
				the design notes
			</a>
		),
	},
} satisfies Meta<typeof WebsiteHoverCard>;

export default meta;
type Story = StoryObj<typeof meta>;

async function hoverLink(canvasElement: HTMLElement) {
	await userEvent.hover(within(canvasElement).getByRole("link"));
	return within(document.body);
}

function cardOf(element: Element): HTMLElement {
	const card = element.closest<HTMLElement>("[data-slot='hover-card-content']");
	if (!card) throw new Error("hover card not found");
	return card;
}

export const PageWithBanner: Story = {
	play: async ({ canvasElement }) => {
		const body = await hoverLink(canvasElement);
		const title = await body.findByText(PREVIEW.title);
		await waitFor(() => expect(title).toBeVisible());
	},
};

export const PageWithThumbnail: Story = {
	decorators: [
		host({
			"linkPreview.get": () => ({
				...PREVIEW,
				image: {
					dataUrl: svgDataUrl(200, 200, "#0f766e"),
					width: 200,
					height: 200,
				},
			}),
		}),
	],
	play: PageWithBanner.play,
};

export const TitleOnly: Story = {
	decorators: [
		host({
			"linkPreview.get": () => ({
				title: PREVIEW.title,
				description: null,
				iconDataUrl: null,
				image: null,
			}),
		}),
	],
	play: PageWithBanner.play,
};

/** A page with no title or description shows its host alone. */
export const NothingFound: Story = {
	decorators: [
		host({
			"linkPreview.get": () => ({
				title: null,
				description: null,
				iconDataUrl: null,
				image: null,
			}),
		}),
	],
	play: async ({ canvasElement }) => {
		const body = await hoverLink(canvasElement);
		await waitFor(() => expect(body.getByText("example.com")).toBeVisible());
	},
};

export const Loading: Story = {
	decorators: [host({})],
	play: async ({ canvasElement }) => {
		const body = await hoverLink(canvasElement);
		await waitFor(() =>
			expect(body.getByLabelText("Loading link preview")).toBeVisible(),
		);
	},
};

export const Unavailable: Story = {
	decorators: [
		host({
			"linkPreview.get": () => {
				throw new Error("The page did not answer");
			},
		}),
	],
	play: async ({ canvasElement }) => {
		const body = await hoverLink(canvasElement);
		const card = cardOf(await body.findByText("example.com"));
		await waitFor(() => expect(card).toBeVisible());
		expect(within(card).queryByLabelText("Loading link preview")).toBeNull();
	},
};

export const LongContent: Story = {
	args: {
		url: `https://docs.example.com${LONG_PATH}`,
		children: (
			<a
				className="text-primary underline"
				href={`https://docs.example.com${LONG_PATH}`}
			>
				the long page
			</a>
		),
	},
	decorators: [
		host({
			"linkPreview.get": () => ({
				...PREVIEW,
				title: `${LONG_TEXT} ${LONG_PATH}`,
				description: `${LONG_PATH} ${LONG_TEXT}`,
			}),
		}),
	],
	play: async ({ canvasElement }) => {
		await userEvent.hover(within(canvasElement).getByRole("link"));
		const label = await within(document.body).findByText(
			/^The settings page renders/,
		);
		const card = cardOf(label);
		await waitFor(() => expect(label).toBeVisible());
		expectInsideBox(card);
		expectNoSqueezedText(card);
	},
};

/** A Slack link reads through the cloud, which never answers in a story. */
export const SlackLoading: Story = {
	args: {
		url: SLACK_URL,
		children: (
			<a className="text-primary underline" href={SLACK_URL}>
				the thread in Slack
			</a>
		),
	},
	play: async ({ canvasElement }) => {
		const body = await hoverLink(canvasElement);
		await waitFor(() =>
			expect(body.getByLabelText("Loading link preview")).toBeVisible(),
		);
	},
};

export const NoWorkspace: Story = {
	decorators: [host({ "linkPreview.get": () => PREVIEW }, "")],
	play: async ({ canvasElement }) => {
		await userEvent.hover(within(canvasElement).getByRole("link"));
		await expect(within(canvasElement).getByRole("link")).not.toHaveAttribute(
			"data-state",
		);
	},
};

export const OpenByKeyboard: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.tab();
		await expect(within(canvasElement).getByRole("link")).toHaveFocus();
		const title = await within(document.body).findByText(PREVIEW.title);
		await waitFor(() => expect(title).toBeVisible());
	},
};
