import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	expectInsideBox,
	expectNoPageScroll,
	expectSoundLayout,
} from "renderer/lib/storybook/layoutChecks";
import { SessionStatusContent } from "./SessionStatusContent";

const NOW = new Date("2026-12-04T20:00:00.000Z");
const HOUR_MS = 60 * 60 * 1000;

const WINDOWS = [
	{
		id: "five_hour",
		label: "5-hour",
		usedPercent: 64,
		resetsAt: new Date(NOW.getTime() + 2 * HOUR_MS),
	},
	{
		id: "seven_day",
		label: "Weekly",
		usedPercent: 21,
		resetsAt: new Date(NOW.getTime() + 74 * HOUR_MS),
	},
	{
		id: "seven_day_opus",
		label: "Weekly Opus",
		usedPercent: 3,
		resetsAt: null,
	},
];

const UNBROKEN_BRANCH =
	"someone/fix-the-composer-layout-when-the-pane-is-narrow-and-the-model-name-is-long-0123456789";

const meta = {
	component: SessionStatusContent,
	decorators: [
		(Story, { parameters }) => (
			<div
				className="rounded-xl border bg-background p-6"
				data-testid="frame"
				style={{ width: parameters.paneWidth ?? 448 }}
			>
				<Story />
			</div>
		),
	],
	args: {
		agent: "Claude Code",
		account: { managed: true, name: "team@acme.example" },
		model: "Sonnet 5.5",
		effort: "High",
		speed: "off",
		mode: "Ask before edits",
		workspace: "worktree",
		branch: "fix-login-flake",
		usage: { contextUsed: 48_200, contextSize: 200_000, costUsd: 0.42 },
		limits: { windows: WINDOWS, status: null, now: NOW },
	},
} satisfies Meta<typeof SessionStatusContent>;

export default meta;
type Story = StoryObj<typeof meta>;

const frame = (canvasElement: HTMLElement) =>
	canvasElement.querySelector("[data-testid=frame]") ?? canvasElement;

export const Full: Story = {};

export const Cloud: Story = { args: { workspace: "cloud", speed: "on" } };

export const Ultrafast: Story = {
	args: { agent: "Codex", model: "6.2 Astra", speed: "ultrafast" },
};

export const Local: Story = { args: { workspace: "local", branch: undefined } };

export const LocalLogin: Story = {
	args: { account: { managed: false, name: "alice@personal.example" } },
};

export const NothingReported: Story = {
	args: {
		agent: undefined,
		account: undefined,
		model: undefined,
		effort: undefined,
		speed: undefined,
		mode: undefined,
		workspace: undefined,
		branch: undefined,
		usage: null,
		limits: { windows: [], status: null, now: NOW },
	},
};

export const ReadingUsage: Story = {
	args: {
		account: undefined,
		limits: { windows: [], status: "Reading usage…", now: NOW },
	},
};

export const StaleUsage: Story = {
	args: {
		limits: { windows: WINDOWS, status: "Usage is out of date", now: NOW },
	},
};

export const NoCost: Story = {
	args: { usage: { contextUsed: 190_000, contextSize: 200_000 } },
};

export const LongValues: Story = {
	args: {
		model:
			"claude-sonnet-5-5-20261201-extended-context-preview-with-a-long-identifier",
		mode: "Plan first, then ask before every edit outside the workspace",
		account: {
			managed: true,
			name: "someone.with.a.very.long.address@a-long-company-domain.example",
		},
		branch: UNBROKEN_BRANCH,
		usage: {
			contextUsed: 987_654_321,
			contextSize: 1_000_000_000,
			costUsd: 123_456.78,
		},
		limits: {
			windows: [
				...WINDOWS,
				{
					id: "model-scoped",
					label:
						"Weekly limit for the extended context preview models of this plan",
					usedPercent: 99,
					resetsAt: new Date(NOW.getTime() + 150 * HOUR_MS),
				},
			],
			status: null,
			now: NOW,
		},
	},
	play: async ({ canvasElement }) => expectSoundLayout(frame(canvasElement)),
};

/** The dialog is never this narrow (sm:max-w-md, 540 px window minimum), so long limit labels may truncate here. */
export const Narrow: Story = {
	parameters: { paneWidth: 320 },
	args: LongValues.args,
	play: async ({ canvasElement }) => {
		expectInsideBox(frame(canvasElement));
		expectNoPageScroll();
	},
};

export const LongValuesGerman: Story = {
	globals: { locale: "de" },
	args: LongValues.args,
	play: async ({ canvasElement }) => expectSoundLayout(frame(canvasElement)),
};
