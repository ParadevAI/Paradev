import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, waitFor, within } from "storybook/test";
import type { RecordMentionItem } from "../../types";
import { RecordMentionList } from "./RecordMentionList";

const PHOTO = `data:image/svg+xml,${encodeURIComponent(
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#2563eb"/></svg>',
)}`;

const items: RecordMentionItem[] = [
	{ kind: "person", id: "user-avi", name: "Avi Peltz", image: PHOTO },
	{ kind: "person", id: "user-kiet", name: "Kiet Ho", image: null },
	{
		kind: "task",
		id: "task-1",
		slug: "PARA-512",
		title: "Name avatar triggers",
		status: { type: "started", color: "#f59e0b", progressPercent: 50 },
	},
	{
		kind: "pull_request",
		id: "pr-10658",
		number: 10658,
		title: "Accessible names for avatars",
		url: "https://github.com/ParadevAI/Paradev/pull/10658",
	},
];

const meta = {
	component: RecordMentionList,
	args: {
		items,
		command: fn(),
	} as unknown as React.ComponentProps<typeof RecordMentionList>,
} satisfies Meta<typeof RecordMentionList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Mixed: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const withPhoto = canvas.getByRole("button", { name: /Avi Peltz/ });
		await waitFor(() => expect(withPhoto.querySelector("img")).not.toBeNull());
		await expect(withPhoto).toHaveAccessibleName("Avi Peltz");
		await expect(
			canvas.getByRole("button", { name: /Kiet Ho/ }),
		).toHaveAccessibleName("Kiet Ho");
	},
};
