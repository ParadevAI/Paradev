import { afterAll, afterEach, describe, expect, mock, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";

const alreadyRegistered = GlobalRegistrator.isRegistered;
if (!alreadyRegistered) GlobalRegistrator.register();
(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { cleanup, fireEvent, render } = await import("@testing-library/react");
const { droppedFiles } = await import("@superset/chat-ui/utils/draggedFiles");
const { dragDropManager } = await import("renderer/lib/dnd");
const { PreviewableImage } = await import("./PreviewableImage");

afterEach(cleanup);
afterAll(async () => {
	if (!alreadyRegistered) await GlobalRegistrator.unregister();
});

const SRC = "data:image/png;base64,iVBORw0KGgo=";

describe("PreviewableImage", () => {
	test("asks to open the preview on click", () => {
		const onClick = mock(() => {});
		const view = render(
			<PreviewableImage
				filename="shot.png"
				mimeType="image/png"
				onClick={onClick}
				onError={mock(() => {})}
				src={SRC}
			/>,
		);
		expect(view.getByAltText("shot.png").getAttribute("src")).toBe(SRC);
		fireEvent.click(view.getByRole("button", { name: "Preview shot.png" }));
		expect(onClick).toHaveBeenCalledTimes(1);
	});

	test("a drag carries the image as a file, until the drag ends", () => {
		const view = render(
			<PreviewableImage
				filename="shot.png"
				mimeType="image/png"
				onClick={mock(() => {})}
				onError={mock(() => {})}
				src={SRC}
			/>,
		);
		const thumbnail = view.getByRole("button", { name: "Preview shot.png" });
		const dataTransfer = new DataTransfer();
		fireEvent.dragStart(thumbnail, { dataTransfer });
		expect(
			droppedFiles(dataTransfer).map(({ name, type, size }) => ({
				name,
				type,
				size,
			})),
		).toEqual([{ name: "shot.png", type: "image/png", size: 8 }]);

		fireEvent.dragStart(thumbnail, { dataTransfer });
		fireEvent.dragEnd(thumbnail, { dataTransfer });
		expect(droppedFiles(dataTransfer)).toEqual([]);
	});

	test("the drag backend of the app lets the drag start", () => {
		const registry = dragDropManager.getRegistry();
		const pane = registry.addTarget("pane", {
			canDrop: () => false,
			hover: () => {},
			drop: () => undefined,
		});
		const view = render(
			<PreviewableImage
				filename="shot.png"
				mimeType="image/png"
				onClick={mock(() => {})}
				onError={mock(() => {})}
				src={SRC}
			/>,
		);
		const thumbnail = view.getByRole("button", { name: "Preview shot.png" });
		const dataTransfer = new DataTransfer();
		const started = fireEvent.dragStart(thumbnail, { dataTransfer });
		if (started) fireEvent.drop(thumbnail, { dataTransfer });
		registry.removeTarget(pane);
		expect(started).toBe(true);
	});

	test("draws no border of its own around the thumbnail", () => {
		const view = render(
			<PreviewableImage
				filename="shot.png"
				mimeType="image/png"
				onClick={mock(() => {})}
				onError={mock(() => {})}
				src={SRC}
			/>,
		);
		const thumbnail = view.getByRole("button", { name: "Preview shot.png" });
		for (const element of [thumbnail, ...thumbnail.querySelectorAll("*")])
			expect(element.className).not.toMatch(/\bborder\b/);
	});
});
