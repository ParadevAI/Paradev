import { afterAll, afterEach, beforeEach, expect, test } from "bun:test";
import type { ReactNode } from "react";
import { alerts, mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";
import type { MessageWorkspace } from "./message-workspace";

registerDom();
afterAll(unregisterDom);

const routes: [string, unknown][] = [];
const presented: string[] = [];
const menus: string[] = [];
const go = (how: string) => (href: unknown) => {
	routes.push([how, href]);
};
mockNative({
	"@superset/composer": {
		presentImage: async (uri: string) => {
			presented.push(uri);
		},
	},
	"@/lib/env": { env: { EXPO_PUBLIC_WEB_URL: "https://web.test" } },
	"@/lib/link-menu": { showLinkMenu: (url: string) => menus.push(url) },
	"expo-router": {
		useRouter: () => ({
			push: go("push"),
			replace: go("replace"),
			dismissTo: go("dismissTo"),
		}),
	},
});
const { act, cleanup, renderHook } = await import("@testing-library/react");
const { MessageWorkspaceProvider } = await import("./message-workspace");
const { useMessageLinks } = await import("./use-message-links");

const WORKSPACE: MessageWorkspace = {
	workspaceId: "ws-1",
	inSheet: false,
	isFocused: () => true,
	repo: { owner: "paradevai", name: "paradev" },
	hostStatus: "ready",
	loadImage: async () => "file:///cache/a.png",
	locateFile: async () => null,
};

let shown = WORKSPACE;
function render(onLinkLongPress?: () => void) {
	return renderHook(() => useMessageLinks({ onLinkLongPress }), {
		wrapper: ({ children }: { children: ReactNode }) => (
			<MessageWorkspaceProvider value={shown}>
				{children}
			</MessageWorkspaceProvider>
		),
	});
}
function links(
	workspace: Partial<MessageWorkspace> = {},
	onLinkLongPress?: () => void,
) {
	shown = { ...WORKSPACE, ...workspace };
	return render(onLinkLongPress).result.current;
}
async function press(url: string, workspace?: Partial<MessageWorkspace>) {
	const { props } = links(workspace);
	await act(async () => props.onLinkPress?.({ url }));
}

const file = (path: string, line?: string) => ({
	pathname: "/workspace/[id]/file",
	params: { id: "ws-1", path, ...(line ? { line } : {}) },
});
const image = {
	id: "1",
	url: "out/a.png",
	altText: "",
	title: "",
	placement: "block",
} as never;

const NO_IMAGE = { uri: "data:," };

beforeEach(() => {
	routes.length = 0;
	presented.length = 0;
	menus.length = 0;
	alerts.length = 0;
});
afterEach(cleanup);

test("a file link opens over the chat and replaces a sheet", async () => {
	await press("src/app.ts:12");
	await press("src/app.ts", { inSheet: true });
	expect(routes).toEqual([
		["push", file("src/app.ts", "12")],
		["replace", file("src/app.ts")],
	]);
});

test("a link to a chat of this workspace goes back to it", async () => {
	await press("superset://workspace/ws-1?sessionId=s-1");
	expect(routes).toEqual([
		[
			"dismissTo",
			{ pathname: "/workspace/[id]", params: { id: "ws-1", tab: "s-1" } },
		],
	]);
});

test("holding a link opens its menu and tells the message", () => {
	let held = 0;
	links({}, () => {
		held += 1;
	}).props.onLinkLongPress?.({ url: "src/app.ts" });
	expect([held, menus]).toEqual([1, ["src/app.ts"]]);
});

test("an image that cannot load is not looked for on the phone, and a tap says what is wrong", async () => {
	const failing = {
		loadImage: async () => {
			throw new Error("no such image");
		},
	};
	const { props } = links(failing);
	expect(await props.resolveImageSource?.(image)).toEqual(NO_IMAGE);
	await act(async () =>
		props.onImagePress?.({ url: "out/a.png", altText: "" }),
	);
	expect(presented).toEqual([]);
	expect(routes).toEqual([["push", file("out/a.png")]]);
});

test("an image that loads after the user left the chat is not shown", async () => {
	const { props } = links({ isFocused: () => false });
	await act(async () =>
		props.onImagePress?.({ url: "out/a.png", altText: "" }),
	);
	expect([presented, routes]).toEqual([[], []]);
});

test("an image waits for the host, and shows its alt text when the host cannot be reached", async () => {
	shown = { ...WORKSPACE, hostStatus: "pending" };
	const { result, rerender } = render();
	const { key } = result.current;
	expect(result.current.props.resolveImageSource?.(image)).toEqual({ uri: "" });

	shown = { ...WORKSPACE, hostStatus: "failed" };
	rerender();
	expect(result.current.key).toBe(key + 1);
	expect(result.current.props.resolveImageSource?.(image)).toEqual(NO_IMAGE);

	shown = WORKSPACE;
	rerender();
	expect(result.current.key).toBe(key + 2);
	expect(await result.current.props.resolveImageSource?.(image)).toEqual({
		uri: "file:///cache/a.png",
	});
});

test("a loaded image stays when the host goes away and comes back", async () => {
	shown = WORKSPACE;
	const { result, rerender } = render();
	const { key } = result.current;
	await result.current.props.resolveImageSource?.(image);
	for (const hostStatus of ["failed", "ready"] as const) {
		shown = { ...WORKSPACE, hostStatus };
		rerender();
	}
	expect(result.current.key).toBe(key);
});
