import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
import { ProductDemo } from "./ProductDemo";

const meta = {
	title: "Download/Product demo",
	component: ProductDemo,
	decorators: [
		(Story) => (
			<div className="max-w-3xl p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof ProductDemo>;

export default meta;
type Story = StoryObj<typeof meta>;

const layers = (root: HTMLElement) => ({
	canvases: () => root.querySelectorAll("canvas").length,
	playing: () =>
		[...root.querySelectorAll("video")]
			.filter((video) => !video.paused)
			.map((video) => video.getAttribute("src")),
});

export const Default: Story = {
	play: async ({ canvasElement }) => {
		const { canvases } = layers(canvasElement);
		await expect(canvases()).toBe(1);
	},
};

const MAX_FRAMES = 120;

/** Checks once per frame, so a slow runner gets as many animation frames as a fast one. */
async function expectWithinFrames(check: () => Promise<unknown>) {
	for (let frame = 0; ; frame++) {
		try {
			await check();
			return;
		} catch (error) {
			if (frame >= MAX_FRAMES) throw error;
			await new Promise((resolve) => requestAnimationFrame(resolve));
		}
	}
}

export const SwitchTwiceQuickly: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const { canvases, playing } = layers(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: "Create Parallel Branches" }),
		);
		fireEvent.click(canvas.getByRole("button", { name: "See Changes" }));
		await expectWithinFrames(async () => expect(canvases()).toBe(1));
		await waitFor(() => expect(playing()).toEqual(["/hero/changes.mp4"]));
	},
};

const MEDIA_EVENTS = ["loadeddata", "canplay", "canplaythrough"];
const media = { held: true };
const holdMedia = (event: Event) => {
	if (media.held) event.stopImmediatePropagation();
};

const layerOpacity = (video: HTMLVideoElement) =>
	Number(getComputedStyle(video.parentElement as HTMLElement).opacity);

export const SwitchBeforeVideoLoads: Story = {
	beforeEach: () => {
		media.held = true;
		for (const type of MEDIA_EVENTS)
			window.addEventListener(type, holdMedia, true);
		return () => {
			for (const type of MEDIA_EVENTS)
				window.removeEventListener(type, holdMedia, true);
		};
	},
	play: async ({ canvasElement }) => {
		const video = (src: string) =>
			canvasElement.querySelector<HTMLVideoElement>(
				`video[src="${src}"]`,
			) as HTMLVideoElement;
		const previous = video("/hero/agents.mp4");
		const selected = video("/hero/changes.mp4");
		await expect(selected.preload).toBe("none");
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "See Changes" }),
		);
		await waitFor(() =>
			expect(selected.readyState).toBeGreaterThanOrEqual(
				HTMLMediaElement.HAVE_CURRENT_DATA,
			),
		);
		for (let frame = 0; frame < 5; frame++)
			await new Promise((resolve) => requestAnimationFrame(resolve));
		await expect(layerOpacity(previous)).toBe(1);
		await expect(layerOpacity(selected)).toBe(0);
		media.held = false;
		selected.dispatchEvent(new Event("loadeddata"));
		await waitFor(() => expect(layerOpacity(selected)).toBe(1));
		await expect(layerOpacity(previous)).toBe(0);
	},
};
