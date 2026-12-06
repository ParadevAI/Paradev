import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { QuoteCard } from "./QuoteCard";

const PLAN_QUOTE = `The reconnect loop starts in the relay client.
It retries on close code 1006 without a backoff,
so a sleeping laptop opens 40 sockets on wake.`;

const LONG_QUOTE = Array.from(
	{ length: 18 },
	(_, index) =>
		`${index + 1}. apps/desktop/src/main/relay/step-${index + 1}.ts: move the retry timer into the connection state machine`,
).join("\n");

const meta = {
	title: "Chat/PromptInput/QuoteCard",
	component: QuoteCard,
	args: {
		text: "Rollback is one click in the deploy dashboard.",
		onRemove: fn(),
	},
	decorators: [
		(Story) => (
			<div className="bg-background p-8 pt-40 text-sm text-foreground">
				<div className="mx-auto flex max-w-2xl">
					<Story />
				</div>
			</div>
		),
	],
} satisfies Meta<typeof QuoteCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SingleLine: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Quote")).toBeVisible();
		await expect(
			canvas.getByText("Rollback is one click in the deploy dashboard."),
		).toBeVisible();
	},
};

export const SeveralLines: Story = {
	args: { text: PLAN_QUOTE },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Quote · 3 lines")).toBeVisible();
		await expect(
			canvas.getByText("The reconnect loop starts in the relay client."),
		).toBeVisible();
	},
};

export const LongFirstLineTruncated: Story = {
	args: {
		text: "packages/host-service/src/workspaces/resolve.ts reads workspaceId before the worktree list has loaded, which is why the first terminal of a new workspace fails.",
	},
	play: async ({ canvasElement }) => {
		const line = within(canvasElement).getByText(/^packages\/host-service/);
		await expect(line.scrollWidth).toBeGreaterThan(line.clientWidth);
	},
};

export const LeadingBlankLinesSkipped: Story = {
	args: { text: "\n\n   bun run test:stories\nbun run build:storybook" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("bun run test:stories")).toBeVisible();
		await expect(canvas.getByText("Quote · 2 lines")).toBeVisible();
	},
};

export const FullTextTooltip: Story = {
	args: { text: PLAN_QUOTE },
	play: async ({ canvasElement }) => {
		await userEvent.hover(
			within(canvasElement).getByText(
				"The reconnect loop starts in the relay client.",
			),
		);
		const tooltip = await within(document.body).findByRole("tooltip");
		await waitFor(() => expect(tooltip).toBeVisible());
		await expect(tooltip).toHaveTextContent(
			"so a sleeping laptop opens 40 sockets on wake.",
		);
	},
};

export const FullTextTooltipOnFocus: Story = {
	args: { text: PLAN_QUOTE },
	play: async () => {
		await userEvent.tab();
		const tooltip = await within(document.body).findByRole("tooltip");
		await waitFor(() => expect(tooltip).toBeVisible());
		await expect(tooltip).toHaveTextContent(
			"so a sleeping laptop opens 40 sockets on wake.",
		);
	},
};

export const LongQuoteTooltipClamped: Story = {
	args: { text: LONG_QUOTE },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Quote · 18 lines")).toBeVisible();
		await userEvent.hover(canvas.getByText("Quote · 18 lines"));
		const tooltip = await within(document.body).findByRole("tooltip");
		await waitFor(() => expect(tooltip).toBeVisible());
	},
};

export const Removed: Story = {
	play: async ({ args, canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Remove quote" }),
		);
		await expect(args.onRemove).toHaveBeenCalledTimes(1);
	},
};
