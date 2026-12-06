import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { AttachmentFileCard } from "../../../../../AttachmentFileCard";
import { PastedTextCard } from "../../../../../PastedTextCard";
import { UploadingOverlay } from "./UploadingOverlay";

const SCREENSHOT = `data:image/svg+xml,${encodeURIComponent(
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#0ea5e9"/><circle cx="32" cy="32" r="18" fill="#f59e0b"/></svg>',
)}`;

const STACK_TRACE = `TypeError: Cannot read properties of undefined (reading 'workspaceId')
    at resolveWorkspace (packages/host-service/src/workspaces/resolve.ts:42:27)
    at async createTerminal (packages/host-service/src/terminals/create.ts:118:21)`;

function overlayOf(canvasElement: HTMLElement) {
	const overlay = canvasElement.querySelector<HTMLElement>("[data-uploading]");
	if (!overlay) throw new Error("The story has no uploading overlay");
	return overlay;
}

const meta = {
	title: "Chat/PromptInput/UploadingOverlay",
	component: UploadingOverlay,
	args: { className: "rounded-xl" },
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-sm text-foreground">
				<div className="mx-auto flex max-w-2xl">
					<Story />
				</div>
			</div>
		),
	],
} satisfies Meta<typeof UploadingOverlay>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OverFileCard: Story = {
	decorators: [
		(Story) => (
			<div aria-busy className="relative shrink-0">
				<AttachmentFileCard name="relay.log" mediaType="text/plain" />
				<Story />
			</div>
		),
	],
	play: async ({ canvasElement }) => {
		const overlay = overlayOf(canvasElement);
		const card = overlay.parentElement?.getBoundingClientRect();
		const box = overlay.getBoundingClientRect();
		await expect(overlay).toHaveAttribute("aria-hidden", "true");
		await expect(box.width).toBe(card?.width);
		await expect(box.height).toBe(card?.height);
		await expect(getComputedStyle(overlay).pointerEvents).toBe("none");
	},
};

export const OverImageThumbnail: Story = {
	decorators: [
		(Story) => (
			<div aria-busy className="relative shrink-0">
				<img
					src={SCREENSHOT}
					alt="sidebar-regression.png"
					className="size-16 rounded-xl border-[0.5px] border-border object-cover"
				/>
				<Story />
			</div>
		),
	],
	play: async ({ canvasElement }) => {
		await expect(overlayOf(canvasElement).getBoundingClientRect().width).toBe(
			64,
		);
		await expect(
			within(canvasElement).getByRole("img", {
				name: "sidebar-regression.png",
			}),
		).toBeVisible();
	},
};

export const OverPastedTextCard: Story = {
	args: { className: "rounded-lg" },
	decorators: [
		(Story) => (
			<div aria-busy className="relative flex shrink-0">
				<PastedTextCard text={STACK_TRACE} />
				<Story />
			</div>
		),
	],
	play: async ({ canvasElement }) => {
		await expect(overlayOf(canvasElement)).toHaveClass("rounded-lg");
		await expect(within(canvasElement).getByText("3 lines")).toBeVisible();
	},
};
