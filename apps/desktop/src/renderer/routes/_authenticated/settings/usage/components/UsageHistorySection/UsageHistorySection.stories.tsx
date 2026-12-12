import type { Meta, StoryObj } from "@storybook/react-vite";
import { expectSoundLayout } from "renderer/lib/storybook/layoutChecks";
import {
	StoryQueryClientProvider,
	type StoryQueryEntry,
} from "renderer/lib/storybook/StoryQueryClientProvider";
import { StoryRouter } from "renderer/lib/storybook/StoryRouter";
import { expect, within } from "storybook/test";
import {
	EMPTY_HISTORY,
	STRESS_HISTORY,
	STRESS_LONG_MODEL,
	STRESS_LONG_WORKSPACE,
	TYPICAL_HISTORY,
} from "./fixtures";
import { UsageHistorySection } from "./UsageHistorySection";

const HISTORY_KEY = ["host-usage-history", null, 30];

const meta = {
	component: UsageHistorySection,
	args: { hostUrl: null },
	decorators: [
		(Story, { parameters }) => (
			<StoryQueryClientProvider
				entries={(parameters.queries as StoryQueryEntry[] | undefined) ?? []}
			>
				<StoryRouter>
					<div
						data-testid="frame"
						style={{ width: parameters.paneWidth ?? 880 }}
					>
						<Story />
					</div>
				</StoryRouter>
			</StoryQueryClientProvider>
		),
	],
} satisfies Meta<typeof UsageHistorySection>;

export default meta;
type Story = StoryObj<typeof meta>;

const frameOf = async (canvasElement: HTMLElement) =>
	within(canvasElement).findByTestId("frame");

const agentShare = (canvasElement: HTMLElement, label: string) =>
	within(canvasElement)
		.getByText(label, { selector: "button span" })
		.closest("button")?.lastElementChild?.textContent;

export const Typical: Story = {
	parameters: {
		queries: [{ queryKey: HISTORY_KEY, data: TYPICAL_HISTORY }],
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(await canvas.findByText("$437*")).toBeVisible();
		await expect(agentShare(canvasElement, "Claude Code")).toBe("76%");
		await expect(agentShare(canvasElement, "Codex")).toBe("24%");
		expectSoundLayout(await frameOf(canvasElement));
	},
};

export const Loading: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByText("Scanning transcript logs…"),
		).toBeVisible();
	},
};

export const LoadFailed: Story = {
	parameters: {
		queries: [
			{ queryKey: HISTORY_KEY, error: new Error("Host is not reachable") },
		],
	},
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByText(
				"Couldn't read usage history from this host.",
			),
		).toBeVisible();
	},
};

export const NoUsage: Story = {
	parameters: {
		queries: [{ queryKey: HISTORY_KEY, data: EMPTY_HISTORY }],
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(await canvas.findByText("$0.00*")).toBeVisible();
		await expect(agentShare(canvasElement, "Claude Code")).toBe("0%");
		expectSoundLayout(await frameOf(canvasElement));
	},
};

export const LongNamesNarrow: Story = {
	parameters: {
		paneWidth: 420,
		queries: [{ queryKey: HISTORY_KEY, data: STRESS_HISTORY }],
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText(STRESS_LONG_MODEL);
		await expect(agentShare(canvasElement, "Claude Code")).toBe("100%");
		await expect(canvas.getAllByText(STRESS_LONG_WORKSPACE)).toHaveLength(1);
		expectSoundLayout(await frameOf(canvasElement));
	},
};
