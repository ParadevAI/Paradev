import type { AppRouter } from "@superset/host-service/trpc";
import { workspaceTrpc } from "@superset/workspace-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterContextProvider,
} from "@tanstack/react-router";
import type { TRPCLink } from "@trpc/client";
import { TRPCClientError } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import {
	type ComponentProps,
	type ContextType,
	type ReactNode,
	useState,
} from "react";
import { HostWorkspacesContext } from "renderer/routes/_authenticated/providers/HostWorkspacesProvider";
import { expect, userEvent } from "storybook/test";
import { ChatPaneActionsProvider } from "../../../../providers/ChatPaneActionsProvider";

export type PaneActions = Omit<
	ComponentProps<typeof ChatPaneActionsProvider>,
	"children"
>;

export const STORY_WORKSPACE_ID = "workspace-story";
export const STORY_TIME_MS = Date.UTC(2026, 10, 18, 12, 5);
export const STORY_NOW_MS = Date.UTC(2026, 10, 18, 12, 30);

/** Fixes `new Date()` and `Date.now()` for one story; returns the cleanup. */
export function freezeStoryTime(): () => void {
	const RealDate = Date;
	class StoryDate extends RealDate {
		constructor(...args: ConstructorParameters<typeof Date> | []) {
			if (args.length === 0) super(STORY_NOW_MS);
			else super(...(args as ConstructorParameters<typeof Date>));
		}
		static override now() {
			return STORY_NOW_MS;
		}
	}
	globalThis.Date = StoryDate as DateConstructor;
	return () => {
		globalThis.Date = RealDate;
	};
}

export const NARROW_PANE_PX = 320;
export const WIDE_PANE_PX = 1100;

/** One answer per host procedure path; a path with no answer stays pending. */
export type HostAnswers = Record<string, (input: unknown) => unknown>;

function answeringLink(answers: HostAnswers): TRPCLink<AppRouter> {
	return () =>
		({ op }) =>
			observable((observer) => {
				const answer = answers[op.path];
				if (!answer) return;
				try {
					observer.next({ result: { type: "data", data: answer(op.input) } });
					observer.complete();
				} catch (error) {
					observer.error(TRPCClientError.from(error as Error));
				}
			});
}

const hostWorkspaces = {
	workspaces: [{ id: STORY_WORKSPACE_ID, name: "checkout-redesign" }],
	isReady: true,
} as unknown as NonNullable<ContextType<typeof HostWorkspacesContext>>;

function createStoryRouter() {
	return createRouter({
		routeTree: createRootRoute(),
		history: createMemoryHistory({ initialEntries: ["/"] }),
	});
}

/**
 * The context a transcript row reads: the pane's actions, a host client that
 * answers from fixtures, the host's workspaces, and a router to navigate with.
 */
export function MessageRowStoryHost({
	actions,
	answers = {},
	children,
}: {
	actions?: PaneActions;
	answers?: HostAnswers;
	children: ReactNode;
}) {
	const [queryClient] = useState(
		() => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
	);
	const [client] = useState(() =>
		workspaceTrpc.createClient({ links: [answeringLink(answers)] }),
	);
	const [router] = useState(createStoryRouter);
	return (
		<QueryClientProvider client={queryClient}>
			<workspaceTrpc.Provider client={client} queryClient={queryClient}>
				<RouterContextProvider router={router}>
					<HostWorkspacesContext.Provider value={hostWorkspaces}>
						<ChatPaneActionsProvider {...actions}>
							{children}
						</ChatPaneActionsProvider>
					</HostWorkspacesContext.Provider>
				</RouterContextProvider>
			</workspaceTrpc.Provider>
		</QueryClientProvider>
	);
}

export function Pane({
	children,
	width,
}: {
	children: ReactNode;
	width: number;
}) {
	return (
		<div data-story-pane="" style={{ width }}>
			{children}
		</div>
	);
}

function svgDataBase64(label: string, fill: string): string {
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400"><rect width="640" height="400" fill="${fill}"/><text x="32" y="220" font-family="sans-serif" font-size="48" fill="white">${label}</text></svg>`;
	return btoa(svg);
}

export const SCREENSHOT_BASE64 = svgDataBase64("Checkout page", "#3b5bdb");
export const DIAGRAM_BASE64 = svgDataBase64("Sequence diagram", "#2b8a3e");

/** A host that reads every image from fixture bytes. */
export const IMAGE_HOST: HostAnswers = {
	"workspace.get": () => ({
		id: STORY_WORKSPACE_ID,
		worktreePath: "/story/worktree",
	}),
	"filesystem.readFile": (input) => {
		const path = (input as { absolutePath: string }).absolutePath;
		if (path.includes("too-large")) {
			return { kind: "bytes", content: "", exceededLimit: true };
		}
		if (path.includes("missing")) throw new Error("ENOENT: no such file");
		return {
			kind: "bytes",
			content: path.includes("diagram") ? DIAGRAM_BASE64 : SCREENSHOT_BASE64,
			exceededLimit: false,
		};
	},
	"attachments.read": () => ({
		mediaType: "image/svg+xml",
		data: SCREENSHOT_BASE64,
	}),
};

function clipsOverflow(element: Element): boolean {
	const style = getComputedStyle(element);
	return style.overflowX !== "visible" || style.overflowY !== "visible";
}

/** Every visible element inside `root` stays inside its box, unless a scroller or clip holds it. */
export function expectContentInside(root: Element) {
	const box = root.getBoundingClientRect();
	for (const element of root.querySelectorAll("*")) {
		const rect = element.getBoundingClientRect();
		if (rect.width === 0 && rect.height === 0) continue;
		let clipped = false;
		for (
			let parent = element.parentElement;
			parent && parent !== root;
			parent = parent.parentElement
		) {
			if (clipsOverflow(parent)) {
				clipped = true;
				break;
			}
		}
		if (clipped) continue;
		expect(rect.left, describe(element)).toBeGreaterThanOrEqual(box.left - 1);
		expect(rect.right, describe(element)).toBeLessThanOrEqual(box.right + 1);
	}
}

/** A text block narrower than this reads as one word per line. */
export function expectMinWidth(element: Element, minPx: number) {
	expect(
		element.getBoundingClientRect().width,
		describe(element),
	).toBeGreaterThanOrEqual(minPx);
}

/** Presses Tab until `target` has focus, so it is reachable by keyboard. */
export async function tabTo(target: Element, maxTabs = 30) {
	for (let tab = 0; tab < maxTabs && document.activeElement !== target; tab++) {
		await userEvent.tab();
	}
	expect(document.activeElement).toBe(target);
}

export function expectNoPageScroll() {
	const page = document.documentElement;
	expect(page.scrollWidth).toBeLessThanOrEqual(page.clientWidth);
}

export function storyPane(canvasElement: HTMLElement): HTMLElement {
	const pane = canvasElement.querySelector<HTMLElement>("[data-story-pane]");
	if (!pane) throw new Error("The story has no pane");
	return pane;
}

function describe(element: Element): string {
	const text = element.textContent?.slice(0, 40) ?? "";
	return `<${element.tagName.toLowerCase()} class="${element.getAttribute("class") ?? ""}"> "${text}"`;
}
