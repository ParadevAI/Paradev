import type { Decorator } from "@storybook/react-vite";
import { darkTheme, lightTheme } from "@superset/shared/themes";
import { workspaceTrpc } from "@superset/workspace-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TRPCClientError, type TRPCLink } from "@trpc/client";
import type { AnyRouter } from "@trpc/server";
import { observable } from "@trpc/server/observable";
import { type ReactNode, useLayoutEffect, useState } from "react";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { useThemeStore } from "renderer/stores/theme/store";
import { expect } from "storybook/test";

export const NARROW_PANE = 320;
export const WIDE_PANE = 960;

export type StoryAnswers = Record<string, (input: unknown) => unknown>;

function answeringLink<TRouter extends AnyRouter>(
	answers: StoryAnswers,
): TRPCLink<TRouter> {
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

/** Cloud and host-service clients that answer the paths named, and leave every other call pending. */
export function StoryTrpc({
	children,
	cloud = {},
	workspace = {},
}: {
	children: ReactNode;
	cloud?: StoryAnswers;
	workspace?: StoryAnswers;
}) {
	const [queryClient] = useState(
		() => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
	);
	const [cloudClient] = useState(() =>
		cloudTrpc.createClient({ links: [answeringLink(cloud)] }),
	);
	const [workspaceClient] = useState(() =>
		workspaceTrpc.createClient({ links: [answeringLink(workspace)] }),
	);
	return (
		<QueryClientProvider client={queryClient}>
			<cloudTrpc.Provider client={cloudClient} queryClient={queryClient}>
				<workspaceTrpc.Provider
					client={workspaceClient}
					queryClient={queryClient}
				>
					{children}
				</workspaceTrpc.Provider>
			</cloudTrpc.Provider>
		</QueryClientProvider>
	);
}

function ThemeStoreSync({
	children,
	dark,
}: {
	children: ReactNode;
	dark: boolean;
}) {
	useLayoutEffect(() => {
		useThemeStore.setState({ activeTheme: dark ? darkTheme : lightTheme });
	}, [dark]);
	return children;
}

/** The code highlighter reads the app theme store, not the page class; keep it on the toolbar theme. */
export const withAppTheme: Decorator = (Story, context) => (
	<ThemeStoreSync dark={context.globals.theme !== "light"}>
		<Story />
	</ThemeStoreSync>
);

export function paneOf(width: number): Decorator {
	return (Story) => (
		<div data-story-pane="" style={{ width }}>
			<Story />
		</div>
	);
}

/** The innermost pane: a story's own width sits inside the meta's. */
export function storyPane(canvasElement: HTMLElement): HTMLElement {
	const pane = [
		...canvasElement.querySelectorAll<HTMLElement>("[data-story-pane]"),
	].at(-1);
	if (!pane) throw new Error("story has no pane decorator");
	return pane;
}

/** Each element's box stays inside the outer box, with one pixel for rounding. */
export async function expectInside(
	outer: Element,
	elements: Iterable<Element>,
): Promise<void> {
	const box = outer.getBoundingClientRect();
	for (const element of elements) {
		const rect = element.getBoundingClientRect();
		if (rect.width === 0 && rect.height === 0) continue;
		await expect(rect.left).toBeGreaterThanOrEqual(box.left - 1);
		await expect(rect.right).toBeLessThanOrEqual(box.right + 1);
	}
}

export async function expectNoPageScroll(
	canvasElement: HTMLElement,
): Promise<void> {
	const root = canvasElement.ownerDocument.documentElement;
	await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
}

export async function expectMinWidth(
	element: Element,
	min: number,
): Promise<void> {
	await expect(element.getBoundingClientRect().width).toBeGreaterThanOrEqual(
		min,
	);
}

/** `new Date()` and `Date.now()` give `now` until the returned function runs. */
export function freezeTime(now: Date): () => void {
	const RealDate = Date;
	const fixed = now.getTime();
	class StoryDate extends RealDate {
		constructor(...args: ConstructorParameters<typeof Date> | []) {
			if (args.length === 0) super(fixed);
			else super(...(args as ConstructorParameters<typeof Date>));
		}
		static override now() {
			return fixed;
		}
	}
	globalThis.Date = StoryDate as DateConstructor;
	return () => {
		globalThis.Date = RealDate;
	};
}
