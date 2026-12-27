import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { CloudWorkspaceListRow } from "./CloudWorkspaceListRow";
import { chipLayoutWidths } from "./components/CloudWorkspaceRowChips/utils/pickChipLayout";
import { CHIP_RESERVED_WIDTH } from "./constants";

const meta = {
	component: CloudWorkspaceListRow,
	decorators: [
		(Story, { parameters }) => (
			<div
				data-row-frame
				className="bg-background p-6"
				style={{ width: parameters.frameWidth ?? 880 }}
			>
				<table className="w-full">
					<tbody>
						<Story />
					</tbody>
				</table>
			</div>
		),
	],
	args: {
		item: {
			workspace: {
				id: "ws-1",
				name: "Cloud presence",
				status: "awake",
				agentStatus: null,
				agentStatusAt: new Date("2026-09-25T11:55:00Z"),
				createdAt: new Date("2026-09-25T09:00:00Z"),
				createdBy: {
					userId: "satya",
					name: "Satya Patel",
					image: "https://github.com/github.png",
				},
			},
			repos: ["superset-sh/superset"],
			pullRequests: [
				{
					url: "https://github.com/superset-sh/superset/pull/7866",
					number: 7866,
					title: "Cloud workspace presence in the sidebar",
					state: "open",
					isDraft: false,
					additions: 412,
					deletions: 57,
				},
			],
			isInSidebar: true,
			isMine: false,
			isRead: true,
		},
		now: new Date("2026-09-25T12:00:00Z"),
		onOpen: fn(),
		onOpenPullRequest: fn(),
		onOpenRepo: fn(),
		onSetInSidebar: fn(),
		showCreator: false,
	},
} satisfies Meta<typeof CloudWorkspaceListRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const InSidebar: Story = {};

export const WithCreator: Story = {
	args: { showCreator: true },
};

export const NotInSidebar: Story = {
	args: { item: { ...meta.args.item, isInSidebar: false } },
};

export const Working: Story = {
	args: {
		item: {
			...meta.args.item,
			workspace: {
				...meta.args.item.workspace,
				agentStatus: "working",
				agentStatusAt: new Date("2026-09-25T11:58:00Z"),
			},
		},
	},
};

export const Creating: Story = {
	args: {
		item: {
			...meta.args.item,
			workspace: {
				...meta.args.item.workspace,
				status: "provisioning",
				agentStatusAt: null,
			},
			pullRequests: [],
		},
	},
};

export const NoReposOrPullRequests: Story = {
	args: { item: { ...meta.args.item, repos: [], pullRequests: [] } },
};

export const ManyReposAndPullRequests: Story = {
	args: {
		item: {
			...meta.args.item,
			repos: [
				"superset-sh/superset",
				"superset-sh/docs",
				"superset-sh/marketing-site",
			],
			pullRequests: [
				{
					url: "https://github.com/superset-sh/superset/pull/7840",
					number: 7840,
					title: "A box never falls back to the organization model keys",
					state: "merged",
					isDraft: false,
					additions: 96,
					deletions: 140,
				},
				{
					url: "https://github.com/superset-sh/superset/pull/7844",
					number: 7844,
					title: "Cloud workspaces ignore environment provider keys",
					state: "open",
					isDraft: false,
					additions: 181,
					deletions: 64,
				},
				{
					url: "https://github.com/superset-sh/superset/pull/7851",
					number: 7851,
					title: "Credential rule probe cleanup",
					state: "open",
					isDraft: true,
					additions: 12,
					deletions: 30,
				},
			],
		},
	},
};

export const LongName: Story = {
	args: {
		item: {
			...meta.args.item,
			workspace: {
				...meta.args.item.workspace,
				name: "Migrate every sandbox from Blaxel to Vercel and keep the goldens warm across regions",
			},
			repos: ["superset-sh/superset", "superset-sh/docs"],
		},
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const name = canvas.getByRole("button", { name: /^Migrate every sandbox/ });
		await expect(name.scrollWidth).toBeGreaterThan(name.clientWidth);
		const chip = canvas.getByRole("button", { name: /superset/ });
		await expect(chip.scrollWidth).toBe(chip.clientWidth);
	},
};

const LONG_REPO = "superset-sh/cloud-workspace-sandbox-golden-images";

type Step = "full" | "compact" | "repo-and-more" | "more";

const chipsOf = (canvasElement: HTMLElement) => {
	const canvas = within(canvasElement);
	return {
		repo: canvas.queryByRole("button", { name: LONG_REPO }),
		pullRequest: canvas.queryByRole("button", { name: "#7866" }),
		more: canvas.queryByRole("button", { name: /^\d+ more items?$/ }),
	};
};

const chipLayoutsOf = (canvasElement: HTMLElement) => {
	const measured = (key: string) =>
		canvasElement.querySelector<HTMLElement>(`[data-measure="${key}"] > *`)
			?.offsetWidth ?? 0;
	return chipLayoutWidths({
		repoFull: measured("repoFull"),
		repoCompact: measured("repoCompact"),
		pullRequest: measured("pullRequest"),
		moreForPullRequests: measured("moreForPullRequests"),
		moreForAll: measured("moreForAll"),
	});
};

/** Sets the frame so the chips get `target` pixels of the row. */
const setChipRoom = async (
	canvasElement: HTMLElement,
	target: number,
	reserved: number,
) => {
	const frame = canvasElement.querySelector<HTMLElement>("[data-row-frame]");
	const row = canvasElement
		.querySelector("[data-measure]")
		?.closest("td > span");
	if (!frame || !row) throw new Error("The story has no row frame");
	const available = row.clientWidth - reserved;
	frame.style.width = `${frame.offsetWidth + target - available}px`;
	await expect(row.clientWidth - reserved).toBe(target);
};

/**
 * Sets the frame so the chips get the middle of the widths where `step` is picked.
 * The step edges move with font metrics, which differ between machines; the middle keeps a margin on both sides.
 */
const fitStep = async (
	canvasElement: HTMLElement,
	step: Step,
	reserved: number,
) => {
	const layouts = chipLayoutsOf(canvasElement);
	const index = layouts.findIndex(([layout]) => layout === step);
	const lowest = layouts[index][1];
	const highest = index === 0 ? lowest + 80 : layouts[index - 1][1];
	await setChipRoom(
		canvasElement,
		Math.round((lowest + highest) / 2),
		reserved,
	);
};

/** At the middle of its widths, the chips of one width step are shown whole, inside the row, with no text cut. */
const showsStep =
	(step: Step, reserved = CHIP_RESERVED_WIDTH.withoutCreator): Story["play"] =>
	async ({ canvasElement }) => {
		await fitStep(canvasElement, step, reserved);
		await waitFor(() => {
			const shown = chipsOf(canvasElement);
			expect(Boolean(shown.repo)).toBe(step !== "more");
			expect(Boolean(shown.more)).toBe(
				step === "repo-and-more" || step === "more",
			);
		});
		const { repo, pullRequest, more } = chipsOf(canvasElement);
		const cell = canvasElement.querySelector("td")?.getBoundingClientRect();
		const expected = {
			pullRequest: step === "full" || step === "compact",
		};
		await expect(Boolean(pullRequest)).toBe(expected.pullRequest);
		for (const chip of [repo, pullRequest, more]) {
			if (!chip) continue;
			const box = chip.getBoundingClientRect();
			await expect(chip.scrollWidth).toBe(chip.clientWidth);
			await expect(box.left).toBeGreaterThanOrEqual(cell?.left ?? 0);
			await expect(box.right).toBeLessThanOrEqual(cell?.right ?? 0);
		}
		if (repo) {
			await expect(
				within(repo).queryByText("cloud-workspace-sandbox-golden-images") !==
					null,
			).toBe(step === "full");
		}
		if (more) {
			await expect(more).toHaveTextContent(step === "more" ? "+2" : "+1");
		}
		const card =
			step === "more"
				? await openWithKeyboard(more as HTMLElement)
				: await hoverCardOf(repo as HTMLElement);
		const name = await within(card).findByText(LONG_REPO);
		await waitFor(() => {
			expect(name).toBeVisible();
			expect(name.scrollWidth).toBeLessThanOrEqual(name.clientWidth);
			expect(name.getBoundingClientRect().right).toBeLessThanOrEqual(
				card.getBoundingClientRect().right,
			);
		});
	};

const openCard = (slot: string) =>
	waitFor(() => {
		const open = document.querySelector<HTMLElement>(
			`[data-slot=${slot}][data-state=open]`,
		);
		expect(open).toBeTruthy();
		return open as HTMLElement;
	});

const hoverCardOf = async (chip: HTMLElement) => {
	await userEvent.hover(chip);
	return openCard("hover-card-content");
};

const openWithKeyboard = async (chip: HTMLElement) => {
	chip.focus();
	await userEvent.keyboard("{Enter}");
	return openCard("popover-content");
};

const longRepo = { item: { ...meta.args.item, repos: [LONG_REPO] } };

export const WidthFull: Story = {
	parameters: { frameWidth: 720 },
	args: longRepo,
	play: showsStep("full"),
};

export const WidthCompactRepo: Story = {
	parameters: { frameWidth: 520 },
	args: longRepo,
	play: showsStep("compact"),
};

export const WidthCompactRepoWithCreator: Story = {
	parameters: { frameWidth: 520 },
	args: {
		showCreator: true,
		item: {
			...meta.args.item,
			workspace: { ...meta.args.item.workspace, createdBy: null },
			repos: [LONG_REPO],
		},
	},
	play: showsStep("compact", CHIP_RESERVED_WIDTH.withCreator),
};

export const WidthRepoAndMore: Story = {
	parameters: { frameWidth: 440 },
	args: longRepo,
	play: async (context) => {
		await showsStep("repo-and-more")?.(context);
		const { more } = chipsOf(context.canvasElement);
		const card = await openWithKeyboard(more as HTMLElement);
		const pullRequest = within(card).getByRole("button", {
			name: /#7866/,
		});
		for (
			let step = 0;
			step < 6 && document.activeElement !== pullRequest;
			step++
		)
			await userEvent.tab();
		await expect(document.activeElement).toBe(pullRequest);
		await userEvent.keyboard("{Enter}");
		await expect(context.args.onOpenPullRequest).toHaveBeenCalledWith(
			"https://github.com/superset-sh/superset/pull/7866",
		);
		await expect(context.args.onOpen).not.toHaveBeenCalled();
	},
};

export const WidthMoreOnly: Story = {
	parameters: { frameWidth: 380 },
	args: longRepo,
	play: showsStep("more"),
};

const MIN_NAME_WIDTH = 64;

/** Below the narrowest chip step, the row drops the chips so a long name keeps its minimum width. */
export const WidthNameFloor: Story = {
	parameters: { frameWidth: 380 },
	args: {
		item: {
			...meta.args.item,
			workspace: {
				...meta.args.item.workspace,
				name: "Migrate every sandbox from Blaxel to Vercel and keep the goldens warm across regions",
			},
			repos: ["superset-sh/superset", LONG_REPO],
		},
	},
	play: async ({ canvasElement }) => {
		const narrowest = Math.min(
			...chipLayoutsOf(canvasElement).map(([, width]) => width),
		);
		await setChipRoom(
			canvasElement,
			narrowest - 20,
			CHIP_RESERVED_WIDTH.withoutCreator,
		);
		const name = within(canvasElement).getByRole("button", {
			name: /^Migrate every sandbox/,
		});
		await waitFor(() =>
			expect(name.getBoundingClientRect().width).toBeGreaterThanOrEqual(
				MIN_NAME_WIDTH,
			),
		);
	},
};

/** Two repositories and no pull request: when only one chip fits, both fold into +2. */
export const WidthReposOnlyMore: Story = {
	parameters: { frameWidth: 380 },
	args: {
		item: {
			...meta.args.item,
			repos: ["superset-sh/superset", LONG_REPO],
			pullRequests: [],
		},
	},
	play: async ({ canvasElement }) => {
		await fitStep(canvasElement, "more", CHIP_RESERVED_WIDTH.withoutCreator);
		const canvas = within(canvasElement);
		const more = await canvas.findByRole("button", { name: "2 more items" });
		await expect(more).toHaveTextContent("+2");
		await expect(
			canvas.queryByRole("button", { name: /and 1 more repository$/ }),
		).toBeNull();
		const cell = canvasElement.querySelector("td")?.getBoundingClientRect();
		await expect(more.getBoundingClientRect().right).toBeLessThanOrEqual(
			cell?.right ?? 0,
		);
	},
};

const MANY_REPOS = Array.from(
	{ length: 12 },
	(_, index) => `superset-sh/sandbox-image-${index + 1}`,
);
const LAST_REPO = MANY_REPOS[MANY_REPOS.length - 1];

const scrollsWithin = async (card: HTMLElement) => {
	const last = within(card).getByRole("button", {
		name: new RegExp(`${LAST_REPO}$`),
	});
	const list = last.parentElement as HTMLElement;
	await expect(list.scrollHeight).toBeGreaterThan(list.clientHeight);
	await expect(card.getBoundingClientRect().bottom).toBeLessThanOrEqual(
		window.innerHeight,
	);
	return { last, list };
};

/** Twelve repositories in the +N popover: the list scrolls, and the last one can be reached and opened by keyboard. */
export const ManyRepositories: Story = {
	parameters: { frameWidth: 380 },
	args: { item: { ...meta.args.item, repos: MANY_REPOS } },
	play: async ({ canvasElement, args }) => {
		await fitStep(canvasElement, "more", CHIP_RESERVED_WIDTH.withoutCreator);
		const more = await within(canvasElement).findByRole("button", {
			name: "13 more items",
		});
		const card = await openWithKeyboard(more);
		const { last, list } = await scrollsWithin(card);
		for (let step = 0; step < 15 && document.activeElement !== last; step++)
			await userEvent.tab();
		await expect(document.activeElement).toBe(last);
		const shown = list.getBoundingClientRect();
		const row = last.getBoundingClientRect();
		await expect(row.top).toBeGreaterThanOrEqual(shown.top);
		await expect(row.bottom).toBeLessThanOrEqual(shown.bottom + 1);
		await userEvent.keyboard("{Enter}");
		await expect(args.onOpenRepo).toHaveBeenCalledWith(LAST_REPO);
	},
};

/** Twelve repositories in the repo chip's hover card: the list scrolls and the card stays in the viewport. */
export const ManyRepositoriesHoverCard: Story = {
	parameters: { frameWidth: 720 },
	args: { item: { ...meta.args.item, repos: MANY_REPOS } },
	play: async ({ canvasElement }) => {
		const chip = within(canvasElement).getByRole("button", {
			name: /and 11 more repositories$/,
		});
		await scrollsWithin(await hoverCardOf(chip));
	},
};

export const Unread: Story = {
	args: {
		item: {
			...meta.args.item,
			workspace: {
				...meta.args.item.workspace,
				agentStatus: "review",
				agentStatusAt: new Date("2026-09-25T11:50:00Z"),
			},
			isRead: false,
		},
	},
};

export const Mine: Story = {
	args: { item: { ...meta.args.item, isMine: true } },
};
