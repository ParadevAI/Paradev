import { afterAll, afterEach, describe, expect, test } from "bun:test";

const reactActGlobal = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
const previousActEnvironment = reactActGlobal.IS_REACT_ACT_ENVIRONMENT;
reactActGlobal.IS_REACT_ACT_ENVIRONMENT = true;
const { cleanup, fireEvent, render, waitFor, within } = await import(
	"@testing-library/react"
);
const { QueryClient, QueryClientProvider } = await import(
	"@tanstack/react-query"
);
const { electronTrpc } = await import("renderer/lib/electron-trpc");
const { AttachmentThumbnail } = await import("./AttachmentThumbnail");
type Part = Parameters<typeof AttachmentThumbnail>[0]["part"];

afterEach(cleanup);
afterAll(() => {
	reactActGlobal.IS_REACT_ACT_ENVIRONMENT = previousActEnvironment;
});

const PNG = btoa("pasted-screenshot");
const SRC = `data:image/png;base64,${PNG}`;

function renderPastedImage() {
	const part = {
		type: "attachment",
		attachmentId: "att-1",
		name: "shot.png",
		mimeType: "image/png",
		sizeBytes: 16,
	} as Part;
	const queryClient = new QueryClient();
	return render(
		<electronTrpc.Provider
			client={electronTrpc.createClient({ links: [] })}
			queryClient={queryClient}
		>
			<QueryClientProvider client={queryClient}>
				<AttachmentThumbnail
					hostRead={async () => ({ mediaType: "image/png", data: PNG })}
					part={part}
				/>
			</QueryClientProvider>
		</electronTrpc.Provider>,
	);
}

describe("AttachmentThumbnail (pasted image)", () => {
	test("clicking the thumbnail opens a full preview of the image", async () => {
		const view = renderPastedImage();
		fireEvent.click(
			await waitFor(() =>
				view.getByRole("button", { name: "Preview shot.png" }),
			),
		);
		const dialog = await waitFor(() => view.getByRole("dialog"));
		expect(within(dialog).getByRole("img").getAttribute("src")).toBe(SRC);
	});

	test("right-click offers image actions instead of the pane menu", async () => {
		const view = renderPastedImage();
		const thumbnail = await waitFor(() =>
			view.getByRole("button", { name: "Preview shot.png" }),
		);
		fireEvent.contextMenu(thumbnail);
		await waitFor(() => view.getByRole("menuitem", { name: "Copy image" }));
		expect(
			view.getByRole("menuitem", { name: "Save to Downloads" }),
		).toBeTruthy();
		fireEvent.click(view.getByRole("menuitem", { name: "Open preview" }));
		const dialog = await waitFor(() => view.getByRole("dialog"));
		expect(within(dialog).getByRole("img").getAttribute("src")).toBe(SRC);
	});
});
