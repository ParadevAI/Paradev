import { afterAll, afterEach, beforeEach, expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);

const SCREEN = "@/screens/(authenticated)/workspace/[id]";
const HOST = "https://relay.test/hosts/a";
const Nothing = () => null;

let params: Record<string, string> = {};
let host: { hostUrl: string | null; isResolving: boolean };
let stat: () => Promise<{ resolvedPath: string; isDirectory: boolean } | null>;
let content = "";
let hostRetries = 0;

mockNative({
	"expo-router": {
		Stack: {
			Screen: ({ options }: { options: { title: string } }) => (
				<h1>{options.title}</h1>
			),
			Title: Nothing,
		},
		useLocalSearchParams: () => params,
	},
	"@/hooks/useWorkspaceHost": {
		useWorkspaceHost: () => ({ workspace: { worktreePath: "/repo" } }),
	},
	[`${SCREEN}/hooks/useWorkspaceHostUrl`]: {
		useWorkspaceHostUrl: () => ({
			...host,
			retryHost: async () => {
				hostRetries += 1;
			},
		}),
	},
	"@/lib/host-service/client": {
		getHostServiceClientByUrl: () => ({
			filesystem: {
				statPath: { mutate: () => stat() },
				resolveFileReference: { query: async () => null },
				readFile: { query: async () => ({ content, exceededLimit: false }) },
			},
		}),
	},
	"@/components/ai-elements/code-block": {
		CODE_BLOCK_PADDING: 12,
		CodeBlockContent: ({ code }: { code: string }) => <pre>{code}</pre>,
	},
	"@/screens/(authenticated)/components/ToolbarAnchor": {
		ToolbarAnchor: Nothing,
		anchorOf: Nothing,
	},
});
const { act, cleanup, fireEvent, render } = await import(
	"@testing-library/react"
);
const { FileViewerScreen } = await import("./FileViewerScreen");

function open() {
	const client = new QueryClient({
		defaultOptions: { queries: { retryDelay: 0 } },
	});
	return render(
		<QueryClientProvider client={client}>
			<FileViewerScreen />
		</QueryClientProvider>,
	);
}

beforeEach(() => {
	params = { id: "ws-1", path: "src/app.ts" };
	host = { hostUrl: HOST, isResolving: false };
	stat = async () => ({ resolvedPath: "/repo/src/app.ts", isDirectory: false });
	content = "const a = 1;";
	hostRetries = 0;
});
afterEach(cleanup);

test("a host that is not known yet is loading, and an unreachable one can be tried again", async () => {
	host = { hostUrl: null, isResolving: true };
	const view = open();
	expect(view.queryByRole("progressbar")).not.toBeNull();
	expect(view.queryByText("Could not load this file.")).toBeNull();
	view.unmount();

	host = { hostUrl: null, isResolving: false };
	const unreachable = open();
	await act(async () => fireEvent.click(unreachable.getByText("Try again")));
	expect(hostRetries).toBe(1);
});

test("a read that failed can be tried again", async () => {
	const found = stat;
	stat = async () => {
		throw new Error("offline");
	};
	const view = open();
	const retry = await view.findByText("Try again");
	stat = found;
	fireEvent.click(retry);
	expect(await view.findByText("const a = 1;")).not.toBeNull();
});

test("a file that is not there and a folder say so", async () => {
	stat = async () => null;
	params.path = "src/old.ts";
	const view = open();
	expect(await view.findByText("Path not found: src/old.ts")).not.toBeNull();
	view.unmount();

	stat = async () => ({ resolvedPath: "/repo/src", isDirectory: true });
	expect(
		await open().findByText("Folders can't be opened here."),
	).not.toBeNull();
});

test("an empty file and an empty image say so", async () => {
	content = "";
	const view = open();
	expect(
		await view.findByText("This file is empty or was deleted."),
	).not.toBeNull();
	view.unmount();

	stat = async () => ({ resolvedPath: "/repo/a.png", isDirectory: false });
	expect(await open().findByText("Could not load this file.")).not.toBeNull();
});
