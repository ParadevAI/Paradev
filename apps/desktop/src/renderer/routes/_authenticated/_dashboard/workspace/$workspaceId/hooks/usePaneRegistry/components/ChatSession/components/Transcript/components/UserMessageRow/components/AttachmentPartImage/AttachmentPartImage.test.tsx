import { afterAll, afterEach, describe, expect, test } from "bun:test";
import type { AppRouter } from "@superset/host-service/trpc";
import type { TRPCLink } from "@trpc/client";

const reactActGlobal = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
const previousActEnvironment = reactActGlobal.IS_REACT_ACT_ENVIRONMENT;
reactActGlobal.IS_REACT_ACT_ENVIRONMENT = true;
const { cleanup, fireEvent, render, waitFor, within } = await import(
	"@testing-library/react"
);
const { QueryClient, QueryClientProvider } = await import(
	"@tanstack/react-query"
);
const { observable } = await import("@trpc/server/observable");
const { workspaceTrpc } = await import("@superset/workspace-client");
const { electronTrpc } = await import("renderer/lib/electron-trpc");
const { ChatPaneActionsProvider } = await import(
	"../../../../../../providers/ChatPaneActionsProvider"
);
const { attachmentSourceKey } = await import(
	"../../../../../../utils/attachmentSource"
);
const { ChatImageGalleryProvider } = await import(
	"../../../../providers/ChatImageGalleryProvider"
);
const { partGalleryImage } = await import("../../../../utils/galleryImages");
const { AttachmentPartImage } = await import("./AttachmentPartImage");

afterEach(cleanup);
afterAll(() => {
	reactActGlobal.IS_REACT_ACT_ENVIRONMENT = previousActEnvironment;
});

const IN_STORAGE = {
	type: "attachment" as const,
	fileId: "8c1f6f8e-3a2b-4c5d-9e0f-112233445566",
	name: "shot.png",
	mimeType: "image/png",
	sizeBytes: 8,
};
const ON_HOST = {
	type: "attachment" as const,
	attachmentId: "att-1",
	name: "receipt.png",
	mimeType: "image/png",
	sizeBytes: 8,
};
const STORED_SRC = `data:image/png;base64,${btoa("storage")}`;

function storedIn(queryClient: InstanceType<typeof QueryClient>) {
	queryClient.setQueryData(attachmentSourceKey(IN_STORAGE), STORED_SRC);
	return queryClient;
}

const hostLink: TRPCLink<AppRouter> = () => () =>
	observable((observer) => {
		observer.next({
			result: { data: { mediaType: "image/png", data: btoa("host") } },
		});
		observer.complete();
	});

describe("AttachmentPartImage", () => {
	test("an attached image opens in the preview, whether storage or the host keeps it", async () => {
		const queryClient = storedIn(new QueryClient());
		const parts = [IN_STORAGE, ON_HOST];
		const view = render(
			<electronTrpc.Provider
				client={electronTrpc.createClient({ links: [] })}
				queryClient={new QueryClient()}
			>
				<workspaceTrpc.Provider
					client={workspaceTrpc.createClient({ links: [hostLink] })}
					queryClient={queryClient}
				>
					<QueryClientProvider client={queryClient}>
						<ChatPaneActionsProvider workspaceId="ws">
							<ChatImageGalleryProvider
								images={parts.flatMap(
									(part) => partGalleryImage("m1", part) ?? [],
								)}
							>
								{parts.map((part) => (
									<AttachmentPartImage key={part.name} owner="m1" part={part} />
								))}
							</ChatImageGalleryProvider>
						</ChatPaneActionsProvider>
					</QueryClientProvider>
				</workspaceTrpc.Provider>
			</electronTrpc.Provider>,
		);
		fireEvent.click(
			await waitFor(() =>
				view.getByRole("button", { name: "Preview shot.png" }),
			),
		);
		const shown = () =>
			within(view.getByRole("dialog")).getByRole("img").getAttribute("src");
		await waitFor(() => expect(shown()).toBe(STORED_SRC));

		fireEvent.keyDown(window, { key: "ArrowRight" });
		await waitFor(() =>
			expect(shown()).toBe(`data:image/png;base64,${btoa("host")}`),
		);
	});

	test("with no workspace host mounted, an image in storage shows but opens nothing", () => {
		const view = render(
			<QueryClientProvider client={storedIn(new QueryClient())}>
				<AttachmentPartImage owner="m1" part={IN_STORAGE} />
			</QueryClientProvider>,
		);
		expect(view.getByAltText("shot.png").getAttribute("src")).toBe(STORED_SRC);
		expect(view.queryByRole("button")).toBeNull();
	});
});
