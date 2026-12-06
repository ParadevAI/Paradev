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
			{banner}
			<div className="relative flex min-h-0 flex-1">
				<main className="relative min-h-0 flex-1">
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

const pinsOf = (canvasElement: HTMLElement) =>
	within(canvasElement).getAllByRole("button", { name: /^\d+ comments?$/ });

/** Where each pin sits on the framed page, so a moved frame does not count as a moved pin. */
const pinsOnPage = (canvasElement: HTMLElement) => {
	const frame = canvasElement.querySelector("iframe")?.getBoundingClientRect();
	if (!frame) throw new Error("The page has no frame");
	return pinsOf(canvasElement).map((each) => {
		const box = each.getBoundingClientRect();
		return `${Math.round(box.left - frame.left)},${Math.round(box.top - frame.top)}`;
	});
};

const expectNoticeAboveContent = async (canvasElement: HTMLElement) => {
	const canvas = within(canvasElement);
	const notice = canvas.getByRole("status").getBoundingClientRect();
	const frame = canvasElement.querySelector("iframe")?.getBoundingClientRect();
	await expect(frame?.top).toBeGreaterThanOrEqual(notice.bottom);
	for (const each of [
		...pinsOf(canvasElement),
		canvas.getByRole("button", { name: "Show all comments" }),
	]) {
		await expect(each.getBoundingClientRect().top).toBeGreaterThanOrEqual(
			notice.bottom,
		);
	}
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
		await expectNoticeAboveContent(canvasElement);
	},
};

/** The same notice on a phone-width page view. */
export const NewVersionAvailableNarrow: Story = {
	...NewVersionAvailable,
	decorators: [
		(Story) => (
			<div className="w-[390px]">
				<Story />
			</div>
		),
	],
	play: async (context) => {
		await NewVersionAvailable.play?.(context);
		const notice = within(context.canvasElement).getByRole("status");
		await expect(notice.scrollWidth).toBeLessThanOrEqual(notice.clientWidth);
	},
};

/** Narrower than the notice's text and button, as a long translation would be: the text stays on one line and is cut short. */
export const NewVersionAvailableTooNarrow: Story = {
	...NewVersionAvailable,
	decorators: [
		(Story) => (
			<div className="w-[180px]">
				<Story />
			</div>
		),
	],
	play: async ({ canvasElement }) => {
		await pin(canvasElement, "5 comments");
		const notice = within(canvasElement).getByRole("status");
		const text = within(notice).getByText("Version 5 is available");
		await expect(notice.getBoundingClientRect().height).toBe(36);
		await expect(text.scrollWidth).toBeGreaterThan(text.clientWidth);
		await expect(text.getClientRects()).toHaveLength(1);
		await expect(
			within(notice).getByRole("button", { name: "View" }),
		).toBeVisible();
	},
};

function NoticeComesAndGoes(args: ComponentProps<typeof PageCommentsView>) {
	const [shown, setShown] = useState(false);
	return (
		<>
			<button type="button" className="sr-only" onClick={() => setShown(true)}>
				Publish version 5
			</button>
			<PageScene
				{...args}
				banner={
					<PageUpdateBanner
						version={shown ? 5 : null}
						onView={() => setShown(false)}
					/>
				}
			/>
		</>
	);
}

/** The notice appears and is dismissed: it moves the page down and back, and each pin stays on its spot of the page. */
export const NoticeAppearsAndGoes: Story = {
	render: (args) => <NoticeComesAndGoes {...args} />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await pin(canvasElement, "5 comments");
		const frameTop = () =>
			canvasElement.querySelector("iframe")?.getBoundingClientRect().top ?? 0;
		const before = pinsOnPage(canvasElement);
		const topBefore = frameTop();
		const reducedMotion = window.matchMedia(
			"(prefers-reduced-motion: reduce)",
		).matches;

		/** Holds the strip's transition halfway, checks the page there, then lets it finish. */
		const halfway = async (strip: Element, from: number, to: number) => {
			const transitions = strip.getAnimations();
			await expect(transitions.length > 0).toBe(!reducedMotion);
			for (const transition of transitions) {
				transition.pause();
				transition.currentTime = 100;
			}
			if (transitions.length > 0) {
				await waitFor(() => {
					expect(frameTop()).toBeGreaterThan(Math.min(from, to) + 1);
					expect(frameTop()).toBeLessThan(Math.max(from, to) - 1);
				});
				await waitFor(() => expect(pinsOnPage(canvasElement)).toEqual(before));
			}
			for (const transition of transitions) transition.finish();
		};

		fireEvent.click(canvas.getByRole("button", { name: "Publish version 5" }));
		const notice = await canvas.findByRole("status");
		const strip = notice.parentElement?.parentElement as HTMLElement;
		await halfway(strip, topBefore, topBefore + 36);
		await waitFor(() => expect(frameTop()).toBe(topBefore + 36));
		await waitFor(() => expect(pinsOnPage(canvasElement)).toEqual(before));
		await expectNoticeAboveContent(canvasElement);

		fireEvent.click(canvas.getByRole("button", { name: "View" }));
		await halfway(strip, topBefore + 36, topBefore);
		await expect(canvas.queryByRole("status")).toBeNull();
		await waitFor(() => expect(frameTop()).toBe(topBefore));
		await waitFor(() => expect(pinsOnPage(canvasElement)).toEqual(before));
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

/** A comment started at the top of the page while the update notice shows: the composer opens below the notice. */
export const ComposingUnderUpdateNotice: Story = {
	render: NewVersionAvailable.render,
	play: async ({ canvasElement }) => {
		const page = await enterCommentMode(canvasElement);
		const target = pick(page, "h1") as HTMLElement;
		target.style.cssText = `position: fixed; top: 0; left: ${target.getBoundingClientRect().left}px`;
		fireEvent.click(target, at(target));
		const canvas = within(canvasElement);
		const card = (
			await canvas.findByPlaceholderText("Write a comment…")
		).closest("[data-comment-ui]");
		const notice = canvas.getByRole("status").getBoundingClientRect();
		await expect(card?.getBoundingClientRect().top).toBeGreaterThanOrEqual(
			notice.bottom,
		);
	},
};
