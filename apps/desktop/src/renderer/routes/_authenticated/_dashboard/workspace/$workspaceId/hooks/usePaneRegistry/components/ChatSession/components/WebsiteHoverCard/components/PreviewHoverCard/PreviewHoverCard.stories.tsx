import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import {
	expectInside,
	NARROW_PANE,
	paneOf,
} from "../../../../utils/chatStoryKit";
import { LONG_URL, PREVIEW, UNBROKEN } from "../WebsitePreviewCard/fixtures";
import { PreviewHoverCard } from "./PreviewHoverCard";

function ControlledCard(props: React.ComponentProps<typeof PreviewHoverCard>) {
	const [open, setOpen] = useState(props.open);
	return (
		<PreviewHoverCard
			{...props}
			onOpenChange={(next) => {
				setOpen(next);
				props.onOpenChange(next);
			}}
			open={open}
		/>
	);
}

const meta = {
	component: PreviewHoverCard,
	render: (args) => <ControlledCard {...args} />,
	decorators: [
		(Story) => (
			<p className="pt-64 font-sans text-sm">
				Read <Story /> before you change the timer.
			</p>
		),
		paneOf(480),
	],
	args: {
		url: "https://docs.example.com/relay/backoff",
		load: { status: "ready", preview: PREVIEW },
		open: false,
		onOpenChange: fn(),
		onWanted: fn(),
		children: (
			<a
				className="text-link underline"
				href="https://docs.example.com/relay/backoff"
				onClick={(event) => event.preventDefault()}
			>
				the backoff notes
			</a>
		),
	},
} satisfies Meta<typeof PreviewHoverCard>;

export default meta;
type Story = StoryObj<typeof meta>;

async function openByFocus(canvasElement: HTMLElement) {
	within(canvasElement).getByRole("link").focus();
	const card = await within(document.body).findByRole("heading", {
		name: /Reconnect backoff|sk_live/,
	});
	await waitFor(() => expect(card).toBeVisible());
	return card;
}

export const Closed: Story = {};

export const OpenOnFocus: Story = {
	play: async ({ args, canvasElement }) => {
		await openByFocus(canvasElement);
		await expect(args.onWanted).toHaveBeenCalled();
	},
};

export const Loading: Story = {
	args: { load: { status: "loading" }, open: true },
};

export const Unavailable: Story = {
	args: { load: { status: "unavailable" }, open: true },
};

export const ClickCloses: Story = {
	args: { open: true },
	play: async ({ args, canvasElement }) => {
		await userEvent.click(within(canvasElement).getByRole("link"));
		await expect(args.onOpenChange).toHaveBeenCalledWith(false);
	},
};

export const LongTextNarrow: Story = {
	decorators: [paneOf(NARROW_PANE)],
	args: {
		url: LONG_URL,
		load: {
			status: "ready",
			preview: { ...PREVIEW, title: `${UNBROKEN} ${PREVIEW.title}` },
		},
	},
	play: async ({ canvasElement }) => {
		const heading = await openByFocus(canvasElement);
		const card = heading.closest("[data-radix-popper-content-wrapper]");
		if (!card) throw new Error("no card");
		await waitFor(() => expectInside(document.body, [card]));
	},
};
