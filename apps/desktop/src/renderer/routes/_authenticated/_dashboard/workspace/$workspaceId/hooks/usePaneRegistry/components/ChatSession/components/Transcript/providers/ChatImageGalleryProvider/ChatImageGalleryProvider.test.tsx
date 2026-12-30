import { afterAll, afterEach, describe, expect, spyOn, test } from "bun:test";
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
	"../../../../providers/ChatPaneActionsProvider"
);
const { AttachmentImage } = await import("../../components/AttachmentImage");
const { galleryImageId } = await import("../../utils/galleryImages");
const { ChatImageGalleryProvider } = await import("./ChatImageGalleryProvider");

const objectUrls = new Map<string, Blob>();
let createdUrls = 0;
const createObjectURL = spyOn(URL, "createObjectURL").mockImplementation(
	(blob) => {
		const url = `blob:test/${createdUrls++}`;
		objectUrls.set(url, blob as Blob);
		return url;
	},
);
const revokeObjectURL = spyOn(URL, "revokeObjectURL").mockImplementation(
	(url) => {
		objectUrls.delete(url);
	},
);

afterEach(cleanup);
afterAll(() => {
	createObjectURL.mockRestore();
	revokeObjectURL.mockRestore();
	reactActGlobal.IS_REACT_ACT_ENVIRONMENT = previousActEnvironment;
});

const DIR = ".superset/attachments";
const images = ["a", "b", "c"].map((name) => ({
	id: galleryImageId(`m-${name}`, `${DIR}/${name}.png`),
	path: `${DIR}/${name}.png`,
	mimeType: "image/png",
	filename: `${name}.png`,
}));

function contentFor(absolutePath: string): string {
	return btoa(absolutePath.split("/").pop() ?? "");
}

function renderGallery(thumbnails: number, gallery = images) {
	const reads: string[] = [];
	const link: TRPCLink<AppRouter> = () => (call) =>
		observable((observer) => {
			let data: unknown;
			if (call.op.path === "workspace.get") data = { worktreePath: "/work" };
			else {
				const { absolutePath } = call.op.input as { absolutePath: string };
				reads.push(absolutePath);
				data = {
					kind: "bytes",
					content: contentFor(absolutePath),
					byteLength: 8,
					exceededLimit: false,
					revision: "r1",
				};
			}
			observer.next({ result: { data } });
			observer.complete();
		});
	const queryClient = new QueryClient();
	const view = render(
		<electronTrpc.Provider
			client={electronTrpc.createClient({ links: [] })}
			queryClient={new QueryClient()}
		>
			<workspaceTrpc.Provider
				client={workspaceTrpc.createClient({ links: [link] })}
				queryClient={queryClient}
			>
				<QueryClientProvider client={queryClient}>
					<ChatPaneActionsProvider workspaceId="ws">
						<ChatImageGalleryProvider images={gallery}>
							{gallery.slice(0, thumbnails).map((image) => (
								<AttachmentImage
									key={image.id}
									owner={image.id.includes("m-a") ? "m-a" : "m-b"}
									path={image.path}
									type={image.mimeType}
								/>
							))}
						</ChatImageGalleryProvider>
					</ChatPaneActionsProvider>
				</QueryClientProvider>
			</workspaceTrpc.Provider>
		</electronTrpc.Provider>,
	);
	return { view, reads };
}

async function shownBytes(view: ReturnType<typeof render>) {
	const image = within(view.getByRole("dialog")).getByRole("img");
	return objectUrls.get(image.getAttribute("src") ?? "")?.text();
}

describe("ChatImageGalleryProvider", () => {
	test("a thumbnail opens its image and the overlay steps through every image, mounted or not", async () => {
		const { view } = renderGallery(1);
		fireEvent.click(
			await waitFor(() => view.getByRole("button", { name: "Preview a.png" })),
		);
		await waitFor(async () => expect(await shownBytes(view)).toBe("a.png"));
		expect(view.getByText("1 of 3")).toBeTruthy();

		fireEvent.keyDown(window, { key: "ArrowRight" });
		await waitFor(async () => expect(await shownBytes(view)).toBe("b.png"));
		fireEvent.click(view.getByRole("button", { name: "Next image" }));
		await waitFor(async () => expect(await shownBytes(view)).toBe("c.png"));
		expect(view.getByText("3 of 3")).toBeTruthy();
	});

	test("stepping past either end wraps around to the other", async () => {
		const { view } = renderGallery(1);
		fireEvent.click(
			await waitFor(() => view.getByRole("button", { name: "Preview a.png" })),
		);
		await waitFor(() => view.getByText("1 of 3"));
		fireEvent.keyDown(window, { key: "ArrowLeft" });
		await waitFor(async () => expect(await shownBytes(view)).toBe("c.png"));
		expect(view.getByText("3 of 3")).toBeTruthy();
		fireEvent.click(view.getByRole("button", { name: "Next image" }));
		await waitFor(async () => expect(await shownBytes(view)).toBe("a.png"));
		expect(view.getByText("1 of 3")).toBeTruthy();
	});

	test("a two-image gallery preloads its only neighbour once", async () => {
		const { view } = renderGallery(1, images.slice(0, 2));
		fireEvent.click(await view.findByRole("button", { name: "Preview a.png" }));
		await waitFor(async () => {
			const bytes = await Promise.all(
				[...objectUrls.values()].map((blob) => blob.text()),
			);
			expect(bytes.filter((value) => value === "b.png")).toHaveLength(1);
		});
		fireEvent.keyDown(window, { key: "ArrowLeft" });
		await waitFor(async () => expect(await shownBytes(view)).toBe("b.png"));
	});

	test("prefetches the neighbours of the open image, across the wrap", async () => {
		const { view, reads } = renderGallery(1);
		await waitFor(() => view.getByRole("button", { name: "Preview a.png" }));
		expect(reads).not.toContain(`/work/${DIR}/b.png`);
		expect(reads).not.toContain(`/work/${DIR}/c.png`);
		fireEvent.click(view.getByRole("button", { name: "Preview a.png" }));
		await waitFor(() => {
			expect(reads).toContain(`/work/${DIR}/b.png`);
			expect(reads).toContain(`/work/${DIR}/c.png`);
		});
	});

	test("closing returns focus to the thumbnail of the image shown", async () => {
		const { view } = renderGallery(2);
		const first = await waitFor(() =>
			view.getByRole("button", { name: "Preview a.png" }),
		);
		fireEvent.click(first);
		await waitFor(() => view.getByRole("dialog"));
		fireEvent.keyDown(window, { key: "ArrowRight" });
		await waitFor(async () => expect(await shownBytes(view)).toBe("b.png"));
		fireEvent.keyDown(window, { key: "Escape" });
		await waitFor(() =>
			expect(document.activeElement).toBe(
				view.getByRole("button", { name: "Preview b.png" }),
			),
		);
	});
});
