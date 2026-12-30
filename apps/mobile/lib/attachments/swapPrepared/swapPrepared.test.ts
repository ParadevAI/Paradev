import { beforeEach, describe, expect, test } from "bun:test";
import type { PromptInputAttachmentInput } from "@/components/ai-elements/prompt-input";
import { useComposerDraftsStore } from "@/screens/(authenticated)/stores/composerDraftsStore";
import { swapPrepared } from "./swapPrepared";
import { waitForPrepared } from "./waitForPrepared";

const KEY = "workspace:test";
const HELD = {
	id: "a",
	preparing: true,
	type: "image" as const,
	uri: "file:///picked.heic",
};
const FITTED: PromptInputAttachmentInput = {
	mediaType: "image/jpeg",
	type: "image",
	uri: "file:///fitted.jpg",
};

const draft = () => useComposerDraftsStore.getState().draftsByKey[KEY];

function deferred() {
	let resolve: (value: PromptInputAttachmentInput | null) => void = () => {};
	const promise = new Promise<PromptInputAttachmentInput | null>((done) => {
		resolve = done;
	});
	return { promise, resolve };
}

function swapInto(discarded: string[], work: () => Promise<unknown>) {
	return swapPrepared(
		KEY,
		HELD,
		work as () => Promise<PromptInputAttachmentInput | null>,
		(uri) => discarded.push(uri),
	);
}

beforeEach(() => {
	useComposerDraftsStore.setState({ draftsByKey: {} });
	useComposerDraftsStore.getState().addAttachments(KEY, [HELD]);
});

describe("swapPrepared", () => {
	test("puts the prepared file in the tray and discards the stand-in", async () => {
		const discarded: string[] = [];

		expect(await swapInto(discarded, async () => FITTED)).toEqual({
			status: "ready",
			item: { ...FITTED, id: "a" },
		});
		expect(draft()?.attachments).toEqual([{ ...FITTED, id: "a" }]);
		expect(discarded).toEqual(["file:///picked.heic"]);
	});

	test("keeps the file when the attachment needs no change", async () => {
		const discarded: string[] = [];
		const same = { type: "image" as const, uri: HELD.uri };

		await swapInto(discarded, async () => same);

		expect(draft()?.attachments).toEqual([{ ...same, id: "a" }]);
		expect(discarded).toEqual([]);
	});

	test("takes an unreadable attachment out of the tray", async () => {
		const discarded: string[] = [];
		const outcome = await swapInto(discarded, () => {
			throw new Error("cannot decode");
		});

		expect(outcome).toEqual({ status: "unreadable" });
		expect(draft()?.attachments).toEqual([]);
		expect(discarded).toEqual(["file:///picked.heic"]);
	});

	test("discards both files when the attachment was removed meanwhile", async () => {
		const work = deferred();
		const discarded: string[] = [];
		const swap = swapInto(discarded, () => work.promise);

		useComposerDraftsStore.getState().removeAttachment(KEY, "a");
		work.resolve(FITTED);

		expect(await swap).toEqual({ status: "removed" });
		expect(draft()?.attachments).toEqual([]);
		expect(discarded).toEqual(["file:///picked.heic", "file:///fitted.jpg"]);
	});
});

describe("waitForPrepared", () => {
	test("gives a send the prepared file, not the stand-in it was handed", async () => {
		const work = deferred();
		const swap = swapInto([], () => work.promise);
		const sending = waitForPrepared(KEY, [HELD]);

		work.resolve(FITTED);
		await swap;

		expect(await sending).toEqual([{ ...FITTED, id: "a" }]);
	});

	test("leaves out an attachment that could not be read", async () => {
		const swap = swapInto([], async () => null);
		const sending = waitForPrepared(KEY, [HELD]);
		await swap;

		expect(await sending).toEqual([]);
	});
});
