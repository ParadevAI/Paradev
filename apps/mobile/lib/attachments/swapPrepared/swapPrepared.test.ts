import { beforeEach, describe, expect, test } from "bun:test";
import type { PromptInputAttachmentInput } from "@/components/ai-elements/prompt-input";
import { useComposerDraftsStore } from "@/screens/(authenticated)/stores/composerDraftsStore";
import { swapPrepared } from "./swapPrepared";

const KEY = "workspace:test";
const HELD = { id: "a", type: "image" as const, uri: "file:///picked.heic" };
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

beforeEach(() => {
	useComposerDraftsStore.setState({ draftsByKey: {} });
	useComposerDraftsStore.getState().addAttachments(KEY, [HELD]);
});

describe("swapPrepared", () => {
	test("holds an unsettled upload until the prepared file takes its place", async () => {
		const work = deferred();
		const discarded: string[] = [];
		const swap = swapPrepared(
			KEY,
			HELD,
			() => work.promise,
			(uri) => discarded.push(uri),
		);

		expect(draft()?.uploads.a).toMatchObject({ fileId: undefined });

		work.resolve(FITTED);
		expect(await swap).toEqual({
			status: "ready",
			item: { ...FITTED, id: "a" },
		});
		expect(draft()?.attachments).toEqual([{ ...FITTED, id: "a" }]);
		expect(draft()?.uploads).toEqual({});
		expect(discarded).toEqual([]);
	});

	test("takes an unreadable attachment out of the tray", async () => {
		const outcome = await swapPrepared(
			KEY,
			HELD,
			() => Promise.reject(new Error("cannot decode")),
			() => {},
		);

		expect(outcome).toEqual({ status: "unreadable" });
		expect(draft()?.attachments).toEqual([]);
	});

	test("discards the prepared file when the attachment was removed meanwhile", async () => {
		const work = deferred();
		const discarded: string[] = [];
		const swap = swapPrepared(
			KEY,
			HELD,
			() => work.promise,
			(uri) => discarded.push(uri),
		);

		useComposerDraftsStore.getState().removeAttachment(KEY, "a");
		work.resolve(FITTED);

		expect(await swap).toEqual({ status: "removed" });
		expect(draft()?.attachments).toEqual([]);
		expect(discarded).toEqual(["file:///fitted.jpg"]);
	});
});
