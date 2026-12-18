import { afterAll, afterEach, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import {
	clearDraggedFiles,
	droppedFiles,
	setDraggedFiles,
} from "./draggedFiles";

const alreadyRegistered = GlobalRegistrator.isRegistered;
if (!alreadyRegistered) GlobalRegistrator.register();

afterEach(clearDraggedFiles);
afterAll(async () => {
	if (!alreadyRegistered) await GlobalRegistrator.unregister();
});

const names = (files: File[]) => files.map((file) => file.name);

test("a drop reads the files of the drag once, with no dragend needed", () => {
	const dataTransfer = new DataTransfer();
	setDraggedFiles(dataTransfer, () => [new File(["png"], "shot.png")]);

	expect(names(droppedFiles(dataTransfer))).toEqual(["shot.png"]);
	expect(droppedFiles(dataTransfer)).toEqual([]);
});

test("the marker of a drag that started in another window gives no files", () => {
	const dataTransfer = new DataTransfer();
	setDraggedFiles(dataTransfer, () => [new File(["png"], "shot.png")]);
	clearDraggedFiles();

	expect(droppedFiles(dataTransfer)).toEqual([]);
});
