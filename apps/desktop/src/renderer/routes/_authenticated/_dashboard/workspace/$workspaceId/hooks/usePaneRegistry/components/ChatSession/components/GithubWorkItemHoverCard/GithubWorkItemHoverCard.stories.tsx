import type { Meta, StoryObj } from "@storybook/react-vite";
import { freezeTime } from "renderer/lib/storybook/freezeTime";
import {
	expectInsideBox,
	expectNoSqueezedText,
} from "renderer/lib/storybook/layoutChecks";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { ChatPaneActionsProvider } from "../../providers/ChatPaneActionsProvider";
import {
	type StoryWorkspaceAnswers,
	StoryWorkspaceTrpcProvider,
} from "../Transcript/fixtureProviders";
import { STORY_WORKSPACE_ID } from "../Transcript/fixtures";
import { ISSUE_URL, NOW_MS, OPEN_PR, PR_URL, STRESS_PR } from "./fixtures";
import { GithubWorkItemHoverCard } from "./GithubWorkItemHoverCard";

function host(
	answers: StoryWorkspaceAnswers,
	workspaceId = STORY_WORKSPACE_ID,
) {
	return (Story: () => React.JSX.Element) => (
		<StoryWorkspaceTrpcProvider answers={answers}>
			<ChatPaneActionsProvider
				openLink={fn(() => true)}
				workspaceId={workspaceId || undefined}
			>
				<p className="pt-64 text-sm">
					The fix is in <Story />, ready for review.
				</p>
			</ChatPaneActionsProvider>
		</StoryWorkspaceTrpcProvider>
	);
}

const meta = {
	component: GithubWorkItemHoverCard,
	beforeEach: () => freezeTime(new Date(NOW_MS)),
	decorators: [host({ "github.getWorkItem": () => OPEN_PR })],
	args: {
		link: { kind: "pr", owner: "acme", repo: "web", number: 4821 },
		url: PR_URL,
		children: (
			<a className="text-primary underline" href={PR_URL}>
				#4821
			</a>
		),
	},
} satisfies Meta<typeof GithubWorkItemHoverCard>;

export default meta;
type Story = StoryObj<typeof meta>;

async function openCard(canvasElement: HTMLElement) {
	await userEvent.hover(within(canvasElement).getByRole("link"));
	const body = within(document.body);
	return body;
}

function cardOf(element: HTMLElement): HTMLElement {
	const card = element.closest<HTMLElement>("[data-slot='hover-card-content']");
	if (!card) throw new Error("hover card not found");
	return card;
}

export const OpenPullRequest: Story = {
	play: async ({ canvasElement }) => {
		const body = await openCard(canvasElement);
		const title = await body.findByText(OPEN_PR.title);
		await waitFor(() => expect(title).toBeVisible());
	},
};

/** The trigger takes focus, so a keyboard user opens the same card. */
export const OpenByKeyboard: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.tab();
		await expect(within(canvasElement).getByRole("link")).toHaveFocus();
		const title = await within(document.body).findByText(OPEN_PR.title);
		await waitFor(() => expect(title).toBeVisible());
	},
};

export const DraftPullRequest: Story = {
	decorators: [
		host({ "github.getWorkItem": () => ({ ...OPEN_PR, draft: true }) }),
	],
	play: OpenPullRequest.play,
};

export const MergedPullRequest: Story = {
	decorators: [
		host({ "github.getWorkItem": () => ({ ...OPEN_PR, state: "merged" }) }),
	],
	play: OpenPullRequest.play,
};

export const ClosedIssue: Story = {
	args: {
		link: { kind: "issue", owner: "acme", repo: "web", number: 4790 },
		url: ISSUE_URL,
		children: (
			<a className="text-primary underline" href={ISSUE_URL}>
				#4790
			</a>
		),
	},
	decorators: [
		host({
			"github.getWorkItem": () => ({
				...OPEN_PR,
				title: "Theme flashes white on first paint",
				state: "closed",
				stateReason: "not_planned",
				baseRefName: null,
				headRefName: null,
			}),
		}),
	],
	play: async ({ canvasElement }) => {
		const body = await openCard(canvasElement);
		await waitFor(() =>
			expect(
				body.getByText("Theme flashes white on first paint"),
			).toBeVisible(),
		);
	},
};

export const EmptyFields: Story = {
	decorators: [
		host({
			"github.getWorkItem": () => ({
				...OPEN_PR,
				summary: "",
				author: null,
				baseRefName: null,
				headRefName: null,
				labels: [],
				assignees: [],
			}),
		}),
	],
	play: OpenPullRequest.play,
};

export const Loading: Story = {
	decorators: [host({})],
	play: async ({ canvasElement }) => {
		const body = await openCard(canvasElement);
		await waitFor(() =>
			expect(body.getByLabelText("Loading GitHub details")).toBeVisible(),
		);
	},
};

export const Unavailable: Story = {
	decorators: [
		host({
			"github.getWorkItem": () => {
				throw new Error("GitHub is not connected");
			},
		}),
	],
	play: async ({ canvasElement }) => {
		const body = await openCard(canvasElement);
		const message = await body.findByText(
			"Details are not available here, but the link still opens.",
		);
		await waitFor(() => expect(message).toBeVisible());
		expect(body.queryByLabelText("Loading GitHub details")).toBeNull();
	},
};

/** Long title, unbroken summary, long branch names, five labels and six assignees. */
export const LongContent: Story = {
	decorators: [host({ "github.getWorkItem": () => STRESS_PR })],
	play: async ({ canvasElement }) => {
		const body = await openCard(canvasElement);
		const title = await body.findByText(STRESS_PR.title);
		const card = cardOf(title);
		await waitFor(() => expect(title).toBeVisible());
		expectInsideBox(card);
		expectNoSqueezedText(card);
	},
};

/** Without a workspace there is no host to ask, so the link shows no card. */
export const NoWorkspace: Story = {
	decorators: [host({ "github.getWorkItem": () => OPEN_PR }, "")],
	play: async ({ canvasElement }) => {
		await userEvent.hover(within(canvasElement).getByRole("link"));
		await expect(within(canvasElement).getByRole("link")).not.toHaveAttribute(
			"data-state",
		);
	},
};
