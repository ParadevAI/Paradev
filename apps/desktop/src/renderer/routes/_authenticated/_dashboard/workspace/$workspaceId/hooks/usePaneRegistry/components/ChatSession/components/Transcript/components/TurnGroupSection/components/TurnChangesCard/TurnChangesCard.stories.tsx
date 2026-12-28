import type { Meta, StoryObj } from "@storybook/react-vite";
import type {
	TurnChangedFile,
	TurnChanges,
	TurnUndoResult,
} from "@superset/chat-runtime";
import { type ReactNode, useState } from "react";
import { offlineHost } from "renderer/lib/storybook/storyOfflineHost";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import {
	ChatPaneActionsProvider,
	type TurnChangesSource,
} from "../../../../../../providers/ChatPaneActionsProvider";
import type { TurnFileChange } from "../../../../utils/turnChangedFiles";
import { LONG_PATH } from "../../../ToolCallRow/fixtures";
import {
	expectLaidOut,
	NARROW_PANE,
	paneDecorator,
	WIDE_PANE,
} from "../../../ToolCallRow/storyChecks";
import { TurnChangesCard } from "./TurnChangesCard";

const FILES: TurnFileChange[] = [
	{
		path: "/repo/src/cart/total.ts",
		kind: "modified",
		stats: { additions: 3, deletions: 3 },
		line: 12,
	},
	{
		path: "/repo/src/cart/discount.ts",
		kind: "added",
		stats: { additions: 18, deletions: 0 },
	},
	{
		path: "/repo/src/cart/legacy.ts",
		kind: "deleted",
		stats: { additions: 0, deletions: 42 },
	},
];

const manyFiles = (
	count: number,
	prefix = "src/cart/module",
): TurnFileChange[] =>
	Array.from({ length: count }, (_, index) => ({
		path: `/repo/${prefix}-${index + 1}.ts`,
		kind: "modified",
		stats: { additions: index + 1, deletions: index },
	}));

const snapshotFile = (file: TurnFileChange): TurnChangedFile => ({
	path: file.path.replace("/repo/", ""),
	status: file.kind,
	additions: file.stats?.additions ?? null,
	deletions: file.stats?.deletions ?? null,
});

const changesOf = (
	files: readonly TurnFileChange[],
	overrides: Partial<TurnChanges> = {},
): TurnChanges => ({
	root: "/repo",
	before: "a1b2c3d",
	after: "d4e5f6a",
	files: files.map(snapshotFile),
	shared: false,
	live: false,
	undone: false,
	committed: [],
	...overrides,
});

let sourceCount = 0;

/** Each source gets its own session id, so stories do not share a cached load. */
function source(
	changes: TurnChanges | null | "pending",
	undo: () => Promise<TurnUndoResult | "unsupported"> = async () => ({
		status: "undone",
		restored: [
			"src/cart/total.ts",
			"src/cart/discount.ts",
			"src/cart/legacy.ts",
		],
		skipped: [],
	}),
): () => TurnChangesSource {
	return () => {
		let current = changes;
		return {
			sessionId: `story-session-${++sourceCount}`,
			load: () =>
				current === "pending"
					? new Promise(() => {})
					: Promise.resolve(current),
			undo: fn(async () => {
				const result = await undo();
				if (
					result !== "unsupported" &&
					result.status === "undone" &&
					current &&
					current !== "pending"
				) {
					current = { ...current, undone: true, undoSkipped: result.skipped };
				}
				return result;
			}),
		};
	};
}

const openDiff = fn();
const openFile = fn();

async function confirmUndo(canvasElement: HTMLElement) {
	await userEvent.click(
		await within(canvasElement).findByRole("button", { name: "Undo" }),
	);
	const dialog = within(await within(document.body).findByRole("alertdialog"));
	await userEvent.click(dialog.getByRole("button", { name: "Undo changes" }));
}

/** Makes a fresh source on each mount, so a story starts from its first state. */
function StoryPaneActions({
	children,
	makeSource,
}: {
	children: ReactNode;
	makeSource: (() => TurnChangesSource) | undefined;
}) {
	const [turnChanges] = useState(() => makeSource?.());
	return (
		<ChatPaneActionsProvider
			openDiff={openDiff}
			openFile={openFile}
			turnChanges={turnChanges}
			worktreePath="/repo"
		>
			{children}
		</ChatPaneActionsProvider>
	);
}

const meta = {
	component: TurnChangesCard,
	decorators: [
		paneDecorator,
		(Story, { parameters }) => (
			<StoryPaneActions
				makeSource={
					parameters.turnChanges as (() => TurnChangesSource) | undefined
				}
			>
				<Story />
			</StoryPaneActions>
		),
		offlineHost,
	],
	args: {
		files: FILES,
		toolCallIds: ["tool-1"],
		turnId: "turn-1",
		newest: true,
	},
} satisfies Meta<typeof TurnChangesCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** No snapshots: counted from the agent's file edits, no Undo. */
export const FromToolCalls: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Review" }),
		);
		await expect(openDiff).toHaveBeenCalledWith(
			{
				paths: [
					"src/cart/total.ts",
					"src/cart/discount.ts",
					"src/cart/legacy.ts",
				],
			},
			undefined,
		);
	},
};

export const OneFile: Story = { args: { files: FILES.slice(0, 1) } };

/** Snapshots still loading: the tool-call files show. */
export const SnapshotsLoading: Story = {
	parameters: { turnChanges: source("pending") },
};

export const FromSnapshotsWithUndo: Story = {
	parameters: { turnChanges: source(changesOf(FILES)) },
	play: async ({ canvasElement }) => {
		await within(canvasElement).findByRole("button", { name: "Undo" });
	},
};

/** Only the newest card offers Undo. */
export const OlderCardNoUndo: Story = {
	args: { newest: false },
	parameters: { turnChanges: source(changesOf(FILES)) },
};

export const UndoConfirm: Story = {
	parameters: { turnChanges: source(changesOf(FILES)) },
	play: async ({ canvasElement }) => {
		await userEvent.click(
			await within(canvasElement).findByRole("button", { name: "Undo" }),
		);
		const dialog = await within(document.body).findByRole("alertdialog");
		await waitFor(() => expect(dialog).toBeVisible());
	},
};

export const UndoPartlyDone: Story = {
	parameters: {
		turnChanges: source(changesOf(FILES), async () => ({
			status: "undone",
			restored: ["src/cart/total.ts"],
			skipped: ["src/cart/discount.ts", "src/cart/legacy.ts"],
		})),
	},
	play: async ({ canvasElement }) => {
		await confirmUndo(canvasElement);
		await expect(
			await within(canvasElement).findByText(
				/Left alone, changed since this turn/,
			),
		).toBeVisible();
		await expect(
			await within(canvasElement).findByText("File changes undone"),
		).toBeVisible();
	},
};

export const UndoRefused: Story = {
	parameters: {
		turnChanges: source(changesOf(FILES), async () => ({
			status: "refused",
			reason: "head-moved",
		})),
	},
	play: async ({ canvasElement }) => {
		await confirmUndo(canvasElement);
		await expect(
			await within(canvasElement).findByText(/HEAD moved/),
		).toBeVisible();
	},
};

export const Undone: Story = {
	parameters: {
		turnChanges: source(
			changesOf(FILES, { undone: true, undoSkipped: ["src/cart/legacy.ts"] }),
		),
	},
};

/** Another chat worked here at the same time: its files are listed apart. */
export const SharedWithOthers: Story = {
	args: { files: FILES.slice(0, 1) },
	parameters: {
		turnChanges: source(
			changesOf([...FILES, ...manyFiles(3, "src/other/file")], {
				shared: true,
			}),
		),
	},
	play: async ({ canvasElement }) => {
		await userEvent.click(
			await within(canvasElement).findByRole("button", {
				name: /Also changed in this workspace/,
			}),
		);
	},
};

/** A shared turn that edited only through the shell claims no file. */
export const SharedNotOwn: Story = {
	args: { files: [] },
	parameters: { turnChanges: source(changesOf(FILES, { shared: true })) },
};

/** Files committed since the turn drop off; with none left the card hides. */
export const AllCommitted: Story = {
	parameters: {
		turnChanges: source(
			changesOf(FILES, {
				committed: FILES.map((file) => file.path.replace("/repo/", "")),
			}),
		),
	},
};

export const NoFiles: Story = { args: { files: [] } };

export const FoldedManyFiles: Story = { args: { files: manyFiles(24) } };

export const ExpandedManyFiles: Story = {
	args: { files: manyFiles(24) },
	play: async ({ canvasElement }) => {
		const toggle = within(canvasElement).getByRole("button", {
			name: "Show 19 more files",
		});
		await userEvent.click(toggle);
		await expect(toggle).toHaveAttribute("aria-expanded", "true");
		await expect(
			within(canvasElement).getAllByRole("button", { name: "Open file" }),
		).toHaveLength(24);
	},
};

const longFiles: TurnFileChange[] = [
	{
		path: LONG_PATH,
		kind: "added",
		stats: { additions: 12_840, deletions: 0 },
	},
	...FILES,
];

export const LongPathsNarrow: Story = {
	args: { files: longFiles },
	parameters: {
		paneWidth: NARROW_PANE,
		turnChanges: source(
			changesOf(
				longFiles.map((file) => ({
					...file,
					path: file.path.startsWith("/repo/")
						? file.path
						: `/repo${file.path}`,
				})),
			),
		),
	},
	play: async ({ canvasElement }) => {
		await within(canvasElement).findByRole("button", { name: "Undo" });
		await expectLaidOut(canvasElement);
	},
};

export const LongPathsWide: Story = {
	args: { files: longFiles },
	parameters: { paneWidth: WIDE_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};
