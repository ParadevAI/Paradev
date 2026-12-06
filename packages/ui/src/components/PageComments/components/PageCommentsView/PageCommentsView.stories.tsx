import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	type ComponentProps,
	type ReactNode,
	useEffect,
	useState,
} from "react";
import {
	expect,
	fireEvent,
	fn,
	userEvent,
	waitFor,
	within,
} from "storybook/test";
import {
	type CommentsScene,
	PAGE,
	PAGE_SHARING,
	PAGE_THREADS,
	PAGE_TITLE,
	PAGE_VERSIONS,
	PRIYA,
	pageSrc,
	SERVED_VERSION,
	STORY_NOW,
	withComments,
} from "../../fixtures";
import { AllCommentsButton } from "../AllCommentsButton";
import { CommentModeToggle } from "../CommentModeToggle";
import { CommentsPanel } from "../CommentsPanel";
import { PageHeader } from "../PageHeader";
import { PageUpdateBanner } from "../PageUpdateBanner";
import { PageCommentsView } from "./PageCommentsView";

const resolved = async () => {};

/** The page as the web app lays it out: header, the framed page with its pins, and the comments panel. */
function PageScene({
	banner,
	...props
}: ComponentProps<typeof PageCommentsView> & { banner?: ReactNode }) {
	const [findRequest, setFindRequest] = useState(0);
	useEffect(() => setFindRequest(1), []);

	return (
		<div className="flex h-screen flex-col bg-background text-foreground">
			<PageHeader
				page={PAGE}
				versions={PAGE_VERSIONS}
				currentUserId={PRIYA.id}
				now={new Date(STORY_NOW)}
				trailing={<CommentModeToggle />}
				onSetVisibility={resolved}
				onSetSharedVersion={resolved}
				onDelete={resolved}
				onDuplicate={resolved}
				onRename={resolved}
				onRefresh={() => {}}
				onPreviewVersion={() => {}}
				sharing={{
					...PAGE_SHARING,
					onUpgrade: () => {},
					onAdd: resolved,
					onRemove: resolved,
					onSetRole: resolved,
					onSetOrganizationRole: resolved,
					onResendInvite: resolved,
				}}
			/>
			<div className="relative flex min-h-0 flex-1">
				<main className="relative min-h-0 flex-1">
					{banner}
					<PageCommentsView
						{...props}
						find={
							props.find
								? { ...props.find, request: props.find.request + findRequest }
								: undefined
						}
					/>
				</main>
				<AllCommentsButton />
				<CommentsPanel servedVersion={SERVED_VERSION} />
			</div>
		</div>
	);
}

const scene = (overrides: CommentsScene = {}): { comments: CommentsScene } => ({
	comments: { threads: PAGE_THREADS, ...overrides },
});

const meta = {
	title: "Page comments/Page view",
	component: PageCommentsView,
	decorators: [withComments],
	render: (args) => <PageScene {...args} />,
	args: { src: pageSrc(), title: PAGE_TITLE, onLinkClick: fn() },
	parameters: scene(),
} satisfies Meta<typeof PageCommentsView>;

export default meta;
type Story = StoryObj<typeof meta>;

const LOADED = { timeout: 5000 };

const pin = (canvasElement: HTMLElement, name: string) =>
	within(canvasElement).findByRole("button", { name }, LOADED);

/** Turns comment mode on and waits until the page inside the frame has it. */
const enterCommentMode = async (canvasElement: HTMLElement) => {
	await pin(canvasElement, "5 comments");
	await userEvent.click(
		within(canvasElement).getByRole("button", { name: "Comment on this page" }),
	);
	const page = canvasElement.querySelector("iframe")?.contentDocument;
	if (!page) throw new Error("The page frame has no document");
	await waitFor(() =>
		expect(page.documentElement.style.cursor).toBe("crosshair"),
	);
	return page;
};

/** A pointer event at the middle of an element of the framed page, where the page's own script reads it. */
const at = (element: Element) => {
	const rect = element.getBoundingClientRect();
	return {
		clientX: rect.left + rect.width / 2,
		clientY: rect.top + rect.height / 2,
	};
};

const pick = (page: Document, selector: string) => {
	const element = page.querySelector(selector);
	if (!element) throw new Error(`The page has no ${selector}`);
	return element;
};

/** Reading: a pin for each open thread, and the button that lists them all. */
export const Reading: Story = {
	play: async ({ canvasElement }) => {
		await pin(canvasElement, "5 comments");
		await expect(
			within(canvasElement).getByRole("button", { name: "Show all comments" }),
		).toHaveTextContent("6");
	},
};

/** A page nobody has commented on: no pins and no comments button until comment mode is on. */
export const NoComments: Story = {
	parameters: scene({ threads: [] }),
	play: async ({ canvasElement }) => {
		const frame = await within(canvasElement).findByTitle(PAGE_TITLE);
		await waitFor(() => expect(frame).toHaveClass("opacity-100"), LOADED);
		await expect(
			within(canvasElement).queryByRole("button", {
				name: "Show all comments",
			}),
		).toBeNull();
	},
};

export const ThreadOpen: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.click(await pin(canvasElement, "5 comments"));
		await expect(
			await within(canvasElement).findByPlaceholderText("Reply to thread…"),
		).toBeVisible();
	},
};

/** Comment mode: what the pointer is over is outlined, and a click would start a comment there. */
export const CommentMode: Story = {
	play: async ({ canvasElement }) => {
		const page = await enterCommentMode(canvasElement);
		const target = pick(page, "ul li:nth-of-type(3)");
		fireEvent.mouseMove(target, at(target));
		await waitFor(() =>
			expect(canvasElement.querySelector(".ring-blue-500\\/70")).toBeVisible(),
		);
	},
};

/** A click in comment mode: the picked element is marked and the composer opens beside it. */
export const NewComment: Story = {
	play: async ({ canvasElement }) => {
		const page = await enterCommentMode(canvasElement);
		const target = pick(page, "p:nth-of-type(4)");
		fireEvent.click(target, at(target));
		await expect(
			await within(canvasElement).findByPlaceholderText("Write a comment…"),
		).toBeVisible();
	},
};

/** The comment is posted and its pin joins the others. */
export const CommentPosted: Story = {
	play: async (context) => {
		await NewComment.play?.(context);
		const canvas = within(context.canvasElement);
		await userEvent.type(
			canvas.getByPlaceholderText("Write a comment…"),
			"Who owns the measurement in December?",
		);
		await userEvent.click(canvas.getByRole("button", { name: "Post comment" }));
		await waitFor(() =>
			expect(canvas.getAllByRole("button", { name: "1 comment" })).toHaveLength(
				5,
			),
		);
	},
};

/** The panel lists every thread; the one written against an earlier version has no pin. */
export const AllComments: Story = {
	play: async ({ canvasElement }) => {
		await pin(canvasElement, "5 comments");
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: "Show all comments" }),
		);
		await expect(await canvas.findByText("Not on this version")).toBeVisible();
	},
};

/** Someone published version 5 while the reader was on version 4. */
export const NewVersionAvailable: Story = {
	render: (args) => (
		<PageScene
			{...args}
			banner={<PageUpdateBanner version={5} onView={fn()} />}
		/>
	),
	play: async ({ canvasElement }) => {
		await pin(canvasElement, "5 comments");
		const canvas = within(canvasElement);
		const banner = canvas.getByRole("status").getBoundingClientRect();
		for (const each of canvas.getAllByRole("button", {
			name: /^\d+ comments?$/,
		})) {
			const pinBox = each.getBoundingClientRect();
			const overlaps =
				pinBox.left < banner.right &&
				banner.left < pinBox.right &&
				pinBox.top < banner.bottom &&
				banner.top < pinBox.bottom;
			await expect(overlaps).toBe(false);
		}
	},
};

/** The host's find bar, answered by the page inside the frame. */
export const FindInPage: Story = {
	args: { find: { request: 0, chords: [] } },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await pin(canvasElement, "5 comments");
		await userEvent.type(
			await canvas.findByPlaceholderText("Find"),
			"activation",
		);
		await expect(await canvas.findByText(/^1 of \d+$/)).toBeVisible();
	},
};

/** A comment started near the bottom while the update notice shows: the composer stays on top. */
export const ComposingUnderUpdateNotice: Story = {
	render: NewVersionAvailable.render,
	play: async ({ canvasElement }) => {
		const page = await enterCommentMode(canvasElement);
		const target = pick(page, "p:last-of-type");
		const frameHeight = page.defaultView?.innerHeight ?? 0;
		const spacer = page.createElement("div");
		spacer.style.height = `${frameHeight - 185 - target.getBoundingClientRect().top}px`;
		target.before(spacer);
		fireEvent.click(target, at(target));
		const canvas = within(canvasElement);
		const card = (
			await canvas.findByPlaceholderText("Write a comment…")
		).closest("[data-comment-ui]");
		const banner = canvas.getByRole("status").getBoundingClientRect();
		const box = card?.getBoundingClientRect();
		if (!box) throw new Error("The composer has no card");
		const left = Math.max(box.left, banner.left);
		const right = Math.min(box.right, banner.right);
		const top = Math.max(box.top, banner.top);
		const bottom = Math.min(box.bottom, banner.bottom);
		await expect(right > left && bottom > top).toBe(true);
		const onTop = document.elementFromPoint(
			(left + right) / 2,
			(top + bottom) / 2,
		);
		await expect(card?.contains(onTop)).toBe(true);
	},
};
