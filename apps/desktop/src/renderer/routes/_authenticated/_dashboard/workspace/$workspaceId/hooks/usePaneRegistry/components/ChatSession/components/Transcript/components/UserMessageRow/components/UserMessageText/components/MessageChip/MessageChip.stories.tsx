import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { commandChip } from "../../../../../../../../utils/commandChip";
import { linkChip } from "../../../../../../../../utils/linkChip";
import {
	expectContentInside,
	freezeStoryTime,
	type HostAnswers,
	MessageRowStoryHost,
	NARROW_PANE_PX,
	Pane,
	STORY_WORKSPACE_ID,
} from "../../../../../../utils/messageRowStories";
import { PR_URL } from "../../../../fixtures";
import { MessageChip } from "./MessageChip";

function chipFor(url: string) {
	const chip = linkChip(url, {
		webUrl: "https://app.paradev.com",
		isDark: true,
	});
	if (!chip) throw new Error(`not a link: ${url}`);
	return chip;
}

const ISSUE_URL = "https://github.com/acme/storefront/issues/412";
const DOCS_URL =
	"https://example.com/docs/payments/checkout/address-validation/postcodes/international-formats-and-edge-cases";

const PR_DETAILS = {
	kind: "pr",
	repo: "acme/storefront",
	number: 1287,
	url: PR_URL,
	title: "fix(checkout): read the postcode from form state",
	state: "open",
	draft: false,
	stateReason: null,
	summary:
		"The submit handler read a stale ref, so a fixed postcode kept its error.",
	author: { login: "story-author", avatarUrl: null },
	baseRefName: "main",
	headRefName: "fix/checkout-postcode-error",
	labels: [{ name: "checkout", color: "1d76db" }],
	assignees: [],
	updatedAt: "2026-11-18T09:00:00.000Z",
};

function withHost(answers: HostAnswers = {}) {
	return (Story: () => React.JSX.Element) => (
		<MessageRowStoryHost
			actions={{ workspaceId: STORY_WORKSPACE_ID, openLink: fn(() => true) }}
			answers={answers}
		>
			<Pane width={640}>
				<Story />
			</Pane>
		</MessageRowStoryHost>
	);
}

const meta = {
	component: MessageChip,
	args: { chip: chipFor(PR_URL), link: PR_URL },
	beforeEach: freezeStoryTime,
	decorators: [withHost()],
} satisfies Meta<typeof MessageChip>;

export default meta;
type Story = StoryObj<typeof meta>;

export const PullRequest: Story = {};

/** Focus opens the details card. */
export const PullRequestCard: Story = {
	decorators: [withHost({ "github.getWorkItem": () => PR_DETAILS })],
	play: async ({ canvasElement }) => {
		within(canvasElement).getByRole("link").focus();
		await waitFor(() =>
			expect(
				within(document.body).getByText(
					"fix(checkout): read the postcode from form state",
				),
			).toBeVisible(),
		);
	},
};

/** The lookup fails; the link still opens. */
export const LookupFails: Story = {
	args: { chip: chipFor(ISSUE_URL), link: ISSUE_URL },
	decorators: [
		withHost({
			"github.getWorkItem": () => {
				throw new Error("Not Found");
			},
		}),
	],
	play: async ({ canvasElement }) => {
		within(canvasElement).getByRole("link").focus();
		await waitFor(() =>
			expect(
				within(document.body).getByText(
					"Details are not available here, but the link still opens.",
				),
			).toBeVisible(),
		);
	},
};

/** The right-click menu offers to copy the link. */
export const LinkMenu: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.pointer({
			keys: "[MouseRight]",
			target: within(canvasElement).getByRole("link"),
		});
		await waitFor(() =>
			expect(within(document.body).getByText("Copy Link")).toBeVisible(),
		);
	},
};

/** A chip with no link: a plain chip. */
export const CommandChip: Story = {
	args: {
		chip: commandChip("review", "Review the current diff"),
		link: undefined,
	},
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).queryByRole("link")).toBeNull();
	},
};

export const LongLinkNarrow: Story = {
	args: { chip: chipFor(DOCS_URL), link: DOCS_URL },
	decorators: [
		(Story) => (
			<div data-narrow="" style={{ width: NARROW_PANE_PX }}>
				<Story />
			</div>
		),
	],
	play: async ({ canvasElement }) => {
		const narrow = canvasElement.querySelector("[data-narrow]");
		if (!narrow) throw new Error("No narrow frame");
		expectContentInside(narrow);
	},
};
