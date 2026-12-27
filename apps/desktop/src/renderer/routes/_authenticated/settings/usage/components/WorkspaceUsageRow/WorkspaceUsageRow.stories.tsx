import type { Meta, StoryObj } from "@storybook/react-vite";
import { expectSoundLayout } from "renderer/lib/storybook/layoutChecks";
import { StoryRouter } from "renderer/lib/storybook/StoryRouter";
import { expect, within } from "storybook/test";
import { WorkspaceUsageRow } from "./WorkspaceUsageRow";

const LONG_REPO =
	"paradev-monorepo-with-a-very-long-checkout-folder-name-from-a-fork";

const meta = {
	component: WorkspaceUsageRow,
	args: {
		row: {
			project: "billing-meter-fix",
			kind: "workspace",
			group: "paradev",
			usd: 131.9,
			tokens: 57_200_000,
		},
		maxValue: 214.3,
		metric: "usd",
		drillable: false,
	},
	decorators: [
		(Story, { parameters }) => (
			<StoryRouter>
				<div data-testid="frame" style={{ width: parameters.paneWidth ?? 420 }}>
					<Story />
				</div>
			</StoryRouter>
		),
	],
} satisfies Meta<typeof WorkspaceUsageRow>;

export default meta;
type Story = StoryObj<typeof meta>;

const barWidth = (canvasElement: HTMLElement) =>
	canvasElement.querySelector<HTMLElement>(".bg-primary\\/60")?.style.width;

export const Workspace: Story = {
	play: async ({ canvasElement }) => {
		await within(canvasElement).findByText("billing-meter-fix");
		await expect(barWidth(canvasElement)).toMatch(/^61\.5\d*%$/);
	},
};

export const Drillable: Story = {
	args: { drillable: true },
	play: async ({ canvasElement }) => {
		const link = await within(canvasElement).findByRole("link");
		await expect(link).toHaveAttribute(
			"href",
			"/settings/usage/workspace/billing-meter-fix",
		);
	},
};

export const Top: Story = {
	args: {
		row: {
			project: "paradev",
			kind: "project",
			group: null,
			usd: 214.3,
			tokens: 84_000_000,
		},
	},
	play: async ({ canvasElement }) => {
		await within(canvasElement).findByText("repo");
		await expect(barWidth(canvasElement)).toBe("100%");
	},
};

export const LongRepoNameNarrow: Story = {
	args: {
		row: {
			project: LONG_REPO,
			kind: "project",
			group: null,
			usd: 214.3,
			tokens: 84_000_000,
		},
	},
	parameters: { paneWidth: 280 },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const name = await canvas.findByText(LONG_REPO);
		const tag = canvas.getByText("repo");
		const cost = canvas.getByText("$214");
		const labelBox = tag.parentElement?.getBoundingClientRect();
		await expect(tag.getBoundingClientRect().right).toBeLessThanOrEqual(
			(labelBox?.right ?? 0) + 0.5,
		);
		await expect(name.scrollWidth).toBeGreaterThan(name.clientWidth);
		await expect(getComputedStyle(name).textOverflow).toBe("ellipsis");
		await expect(cost.scrollWidth).toBeLessThanOrEqual(cost.clientWidth);
		expectSoundLayout(await canvas.findByTestId("frame"));
	},
};
