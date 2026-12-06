import type { Meta, StoryObj } from "@storybook/react-vite";
import type { BrowserExtension } from "main/lib/browser/extension-host/browser-extensions";
import { expect, within } from "storybook/test";
import { PinnedExtensionButtons } from "./PinnedExtensionButtons";

const extension = (
	id: string,
	name: string,
	badge: string | null,
): BrowserExtension => ({
	id,
	name,
	version: "1.0.0",
	icon: null,
	title: name,
	badge: badge === null ? null : { text: badge, color: [217, 48, 37, 255] },
	pinned: true,
	popupOpen: false,
	turnedOff: false,
});

const meta = {
	component: PinnedExtensionButtons,
	decorators: [
		(Story) => (
			<div className="@container/browser-toolbar flex w-[600px] items-center bg-background p-6">
				<Story />
			</div>
		),
	],
	args: {
		paneId: "pane-1",
		extensions: [
			extension("a", "Ad blocker", "7"),
			extension("b", "Bookmarks", null),
			extension("c", "Clipper", "12"),
			extension("d", "Dark mode", null),
			extension("e", "Email", "999+"),
			extension("f", "Feeds", null),
		],
	},
} satisfies Meta<typeof PinnedExtensionButtons>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Badges of 1, 2 and 4 characters keep the icon's corner, grow left, and stay off the buttons next to them. */
export const BadgeWidths: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		for (const [previous, label, next] of [
			[null, "Ad blocker (7)", "Bookmarks"],
			["Bookmarks", "Clipper (12)", "Dark mode"],
			["Dark mode", "Email (999+)", "Feeds"],
		] as const) {
			const rect = (name: string) =>
				canvas.getByRole("button", { name }).getBoundingClientRect();
			const badge = canvas
				.getByRole("button", { name: label })
				.querySelector("[data-slot=count-badge]")
				?.getBoundingClientRect();
			await expect(badge?.right).toBeLessThanOrEqual(rect(label).right);
			if (previous) {
				await expect(badge?.left).toBeGreaterThanOrEqual(rect(previous).right);
			}
			await expect(badge?.right).toBeLessThanOrEqual(rect(next).left);
		}
	},
};
