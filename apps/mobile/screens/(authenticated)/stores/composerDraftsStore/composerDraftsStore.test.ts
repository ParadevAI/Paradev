import { beforeEach, describe, expect, test } from "bun:test";
import {
	createDraftsStorage,
	draftKeysFor,
	EMPTY_DRAFT,
	useComposerDraftsStore,
} from "./composerDraftsStore";

const KEY = "workspace:test";

const draftText = (key: string) =>
	useComposerDraftsStore.getState().draftsByKey[key]?.text;

let row: string | null;
let writes: number;
let readRow: () => string | null;

async function startApp() {
	const storage = createDraftsStorage({
		getItem: async () => readRow(),
		setItem: async (_name, value) => {
			writes++;
			row = value;
		},
		removeItem: async () => {
			row = null;
		},
	});
	useComposerDraftsStore.persist.setOptions({ storage });
	useComposerDraftsStore.setState({ draftsByKey: {}, hasHydrated: false });
	await useComposerDraftsStore.persist.rehydrate();
}

const uploads = () =>
	useComposerDraftsStore.getState().draftsByKey[KEY]?.uploads;

beforeEach(async () => {
	row = null;
	readRow = () => row;
	await startApp();
	writes = 0;
});

describe("composerDraftsStore uploads", () => {
	// SUPER-3442: a host workspace never uploads at attach time, so a seeded
	// entry stayed at 0% and the composer refused to send.
	test("adding an attachment records no upload until one begins", () => {
		useComposerDraftsStore
			.getState()
			.addAttachments(KEY, [{ id: "a", type: "image", uri: "file:///a.jpg" }]);

		expect(uploads()).toEqual({});
	});

	test("beginUpload starts tracking an attachment the draft holds", () => {
		const store = useComposerDraftsStore.getState();
		store.addAttachments(KEY, [
			{ id: "a", type: "image", uri: "file:///a.jpg" },
		]);
		store.beginUpload(KEY, "a");

		expect(uploads()).toEqual({
			a: { progress: 0, fileId: undefined, error: undefined },
		});
	});
});

describe("composerDraftsStore after a restart", () => {
	test("the text comes back without its attachments", async () => {
		const store = useComposerDraftsStore.getState();
		store.setText(KEY, "fix the login");
		store.addAttachments(KEY, [
			{ id: "a", type: "image", uri: "file:///a.jpg" },
		]);
		store.beginUpload(KEY, "a");
		await startApp();

		expect(useComposerDraftsStore.getState().draftsByKey[KEY]).toEqual({
			text: "fix the login",
			attachments: [],
			uploads: {},
		});
	});

	test("a sent draft stays cleared", async () => {
		const store = useComposerDraftsStore.getState();
		store.setText(KEY, "sent");
		store.clearDraft(KEY);
		store.setText(KEY, "");
		await startApp();

		expect(draftText(KEY)).toBeUndefined();
	});

	test("accounts, organizations and workspaces do not share a draft", async () => {
		const maya = draftKeysFor("maya", "org-1");
		const keys = [
			maya.home,
			maya.workspace("a"),
			maya.workspace("b"),
			draftKeysFor("maya", "org-2").home,
			draftKeysFor("leo", "org-1").home,
			draftKeysFor("leo", "org-1").workspace("a"),
		];
		for (const [index, key] of keys.entries())
			useComposerDraftsStore.getState().setText(key, `draft ${index}`);
		await startApp();

		expect(keys.map(draftText)).toEqual(
			keys.map((_, index) => `draft ${index}`),
		);
	});

	test("the drafts changed longest ago go first", async () => {
		const store = useComposerDraftsStore.getState();
		for (let index = 0; index <= 100; index++)
			store.setText(`workspace:${index}`, "draft");
		store.setText("workspace:0", "changed last");
		await startApp();

		expect(draftText("workspace:0")).toBe("changed last");
		expect(draftText("workspace:1")).toBeUndefined();
		expect(draftText("workspace:2")).toBe("draft");
	});

	test("a draft too long to save does not push out the others", async () => {
		const store = useComposerDraftsStore.getState();
		store.setText("workspace:short", "short");
		store.setText("workspace:long", "x".repeat(400_000));
		store.setText("workspace:huge", "x".repeat(500_001));
		expect(draftText("workspace:huge")).toHaveLength(500_001);
		await startApp();

		expect(draftText("workspace:short")).toBe("short");
		expect(draftText("workspace:long")).toHaveLength(400_000);
		expect(draftText("workspace:huge")).toBeUndefined();
	});

	test.each([
		[
			"the read fails",
			() => {
				throw new Error("disk error");
			},
		],
		["the row cannot be parsed", () => "{"],
	])("the saved drafts are still there after a start where %s", async (_name, failedRead) => {
		useComposerDraftsStore.getState().setText(KEY, "saved");
		readRow = failedRead;
		await startApp();
		expect(useComposerDraftsStore.getState().hasHydrated).toBe(true);
		useComposerDraftsStore.getState().setText("workspace:other", "typed");

		readRow = () => row;
		await startApp();
		expect(draftText(KEY)).toBe("saved");
	});

	test("sign-out removes drafts that could not be read", async () => {
		useComposerDraftsStore.getState().setText(KEY, "private");
		readRow = () => "{";
		await startApp();
		useComposerDraftsStore.getState().clearAllDrafts();

		readRow = () => row;
		await startApp();
		expect(draftText(KEY)).toBeUndefined();
	});

	test("only a changed text is written", () => {
		const store = useComposerDraftsStore.getState();
		store.setText(KEY, "look at this");
		store.setText("workspace:other", "other");
		expect(writes).toBe(2);

		store.addAttachments(KEY, [
			{ id: "a", type: "image", uri: "file:///a.jpg" },
		]);
		store.beginUpload(KEY, "a");
		store.setUploadProgress(KEY, "a", 0.5);
		store.finishUpload(KEY, "a", "file");
		store.removeAttachment(KEY, "a");
		expect(writes).toBe(2);
	});

	test("a write that failed is made again", async () => {
		let diskFull = true;
		const storage = createDraftsStorage({
			getItem: () => null,
			setItem: async (_name, value) => {
				if (diskFull) throw new Error("disk full");
				row = value;
			},
			removeItem: () => {},
		});
		const value = {
			state: { draftsByKey: { [KEY]: { ...EMPTY_DRAFT, text: "typed" } } },
		};
		await storage?.getItem("drafts");
		await expect(storage?.setItem("drafts", value)).rejects.toThrow(
			"disk full",
		);

		diskFull = false;
		await storage?.setItem("drafts", value);
		expect(row).toContain("typed");
	});
});
