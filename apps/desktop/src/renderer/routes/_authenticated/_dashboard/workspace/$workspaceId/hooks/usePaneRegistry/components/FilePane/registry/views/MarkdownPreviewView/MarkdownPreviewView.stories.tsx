import type { Meta, StoryObj } from "@storybook/react-vite";
import { type ReactNode, useState } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import type { SharedFileDocument } from "../../../../../../../state/fileDocumentStore";
import { clearPaneScrollStateCache } from "../../../../../../../state/paneScrollStateCache/paneScrollStateCache";
import { MarkdownPreviewView } from "./MarkdownPreviewView";

const FILE_PATH = "/repo/docs/relay-reconnect.md";

const STEPS = Array.from(
	{ length: 40 },
	(_, index) =>
		`## Step ${index + 1}\n\nThe relay closed the socket before the host answered, so the desktop app scheduled another attempt.`,
).join("\n\n");

const relayNotes: SharedFileDocument = {
	id: `story-workspace:${FILE_PATH}`,
	workspaceId: "story-workspace",
	absolutePath: FILE_PATH,
	content: {
		kind: "text",
		value: `---\nowner: relay-team\n---\n\n# Relay reconnect notes\n\n${STEPS}`,
		revision: "1",
	},
	dirty: false,
	pendingSave: false,
	saveError: null,
	conflict: null,
	orphaned: false,
	hasExternalChange: false,
	isBinary: false,
	byteSize: 4096,
	setContent: fn(),
	save: fn(async () => ({ status: "saved" as const, revision: "2" })),
	compareWithDisk: fn(async () => {}),
	reload: fn(async () => {}),
	loadUnlimited: fn(async () => {}),
	resolveConflict: fn(async () => {}),
	clearSaveError: fn(),
	subscribe: () => () => {},
	getVersion: () => 1,
};

function TwoTabs({ children }: { children: ReactNode }) {
	const [fileTabShown, setFileTabShown] = useState(true);
	return (
		<div className="flex h-96 flex-col">
			<div className="flex gap-2 p-2">
				<button type="button" onClick={() => setFileTabShown(true)}>
					relay-reconnect.md
				</button>
				<button type="button" onClick={() => setFileTabShown(false)}>
					Terminal
				</button>
			</div>
			<div className="min-h-0 flex-1">{fileTabShown && children}</div>
		</div>
	);
}

const meta = {
	component: MarkdownPreviewView,
	args: {
		document: relayNotes,
		filePath: FILE_PATH,
		workspaceId: "story-workspace",
		paneId: "pane-1",
		isActive: true,
		onChangeView: fn(),
		onForceView: fn(),
	},
} satisfies Meta<typeof MarkdownPreviewView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const KeepsScrollAcrossTabSwitch: Story = {
	beforeEach: clearPaneScrollStateCache,
	decorators: [
		(Story) => (
			<TwoTabs>
				<Story />
			</TwoTabs>
		),
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const heading = await canvas.findByRole("heading", { name: "Step 12" });
		const scrolled = new Promise((resolve) =>
			window.addEventListener("scroll", resolve, { capture: true, once: true }),
		);
		heading.scrollIntoView();
		await scrolled;
		const top = heading.getBoundingClientRect().top;

		await userEvent.click(canvas.getByRole("button", { name: "Terminal" }));
		await userEvent.click(
			canvas.getByRole("button", { name: "relay-reconnect.md" }),
		);

		await waitFor(() =>
			expect(
				canvas.getByRole("heading", { name: "Step 12" }).getBoundingClientRect()
					.top,
			).toBeCloseTo(top, 0),
		);
	},
};
