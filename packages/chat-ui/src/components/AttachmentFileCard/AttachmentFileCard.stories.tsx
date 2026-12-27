import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { AttachmentFileCard } from "./AttachmentFileCard";

const meta = {
	title: "Chat/AttachmentFileCard",
	component: AttachmentFileCard,
	args: {
		name: "ComposerBody.tsx",
		mediaType: "text/typescript",
		onClick: fn(),
	},
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-sm text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof AttachmentFileCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const CodeFile: Story = {
	play: async ({ args, canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: /ComposerBody/ }),
		);
		await expect(args.onClick).toHaveBeenCalledTimes(1);
	},
};

export const DataFile: Story = {
	args: { name: "bun.lock", mediaType: "" },
};

export const Archive: Story = {
	args: { name: "host-service-logs.tar.gz", mediaType: "application/gzip" },
};

export const Document: Story = {
	args: { name: "release-runbook.pdf", mediaType: "application/pdf" },
};

export const ImageWithoutPreview: Story = {
	args: { name: "sidebar-regression.heic", mediaType: "image/heic" },
};

export const Audio: Story = {
	args: { name: "standup-2026-12-04.m4a", mediaType: "audio/mp4" },
};

export const NoExtension: Story = {
	args: { name: "Dockerfile", mediaType: "" },
};

export const LongName: Story = {
	args: {
		name: "useWorkspaceTerminalSessionReconnectWithBackoff.node-test.ts",
		mediaType: "text/typescript",
	},
};

export const NotClickable: Story = {
	args: { name: "drizzle.config.ts", onClick: undefined },
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).queryByRole("button")).toBeNull();
	},
};
