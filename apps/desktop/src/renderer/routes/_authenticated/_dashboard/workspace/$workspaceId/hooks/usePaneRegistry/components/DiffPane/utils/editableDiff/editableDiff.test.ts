import { describe, expect, test } from "bun:test";
import {
	type FileDiffMetadata,
	hydratePartialDiff,
	parsePatchFiles,
} from "@pierre/diffs";
import {
	canPrepareDiffForEditing,
	createNewFileEditDiff,
	needsNewFileContentsToEdit,
} from "./editableDiff";

function parse(patch: string): FileDiffMetadata {
	const fileDiff = parsePatchFiles(patch, "key")[0]?.files[0];
	if (!fileDiff) throw new Error("patch did not parse");
	return fileDiff;
}

const newFilePatch = parse(
	"diff --git a/new.ts b/new.ts\nnew file mode 100644\nindex 0000000..1111111\n--- /dev/null\n+++ b/new.ts\n@@ -0,0 +1,2 @@\n+one\n+two\n",
);
const changePatch = parse(
	"diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1 +1 @@\n-old\n+new\n",
);
const renameChangedPatch = parse(
	"diff --git a/old.ts b/moved.ts\nsimilarity index 50%\nrename from old.ts\nrename to moved.ts\n--- a/old.ts\n+++ b/moved.ts\n@@ -1 +1 @@\n-old\n+new\n",
);
const renamePurePatch = parse(
	"diff --git a/old.ts b/moved.ts\nsimilarity index 100%\nrename from old.ts\nrename to moved.ts\n",
);
const deletedPatch = parse(
	"diff --git a/gone.ts b/gone.ts\ndeleted file mode 100644\n--- a/gone.ts\n+++ /dev/null\n@@ -1 +0,0 @@\n-gone\n",
);

describe("canPrepareDiffForEditing", () => {
	test("accepts a hydratable change or rename and a partial new file", () => {
		expect(canPrepareDiffForEditing(changePatch)).toBe(true);
		expect(canPrepareDiffForEditing(renameChangedPatch)).toBe(true);
		expect(canPrepareDiffForEditing(renamePurePatch)).toBe(true);
		expect(canPrepareDiffForEditing(newFilePatch)).toBe(true);
	});

	test("rejects a partial diff that can't be hydrated", () => {
		expect(canPrepareDiffForEditing(deletedPatch)).toBe(false);
	});
});

describe("canPrepareDiffForEditing matches @pierre/diffs", () => {
	test("Pierre hydrates a partial change or rename but not a new or deleted file", () => {
		const hydrate = (fileDiff: FileDiffMetadata) => () =>
			hydratePartialDiff("clone", fileDiff, {
				oldFile:
					fileDiff.type === "rename-pure"
						? null
						: { name: fileDiff.name, contents: "old\n" },
				newFile: { name: fileDiff.name, contents: "new\n" },
			});
		expect(renameChangedPatch.type).toBe("rename-changed");
		expect(renamePurePatch.type).toBe("rename-pure");
		expect(hydrate(changePatch)).not.toThrow();
		expect(hydrate(renameChangedPatch)).not.toThrow();
		expect(hydrate(renamePurePatch)).not.toThrow();
		expect(hydrate(newFilePatch)).toThrow("cannot be hydrated");
		expect(hydrate(deletedPatch)).toThrow("cannot be hydrated");
	});
});

describe("createNewFileEditDiff", () => {
	test("a partial new-file diff becomes one an edit session can attach to", () => {
		expect(needsNewFileContentsToEdit(newFilePatch)).toBe(true);

		const complete = createNewFileEditDiff(newFilePatch, "one\ntwo\n");
		if (!complete) throw new Error("contents should match the patch");
		expect(complete.isPartial).toBe(false);
		expect(complete.type).toBe("new");
		expect(complete.name).toBe("new.ts");
		expect(complete.additionLines).toEqual(["one\n", "two\n"]);
		expect(needsNewFileContentsToEdit(complete)).toBe(false);
	});

	test("contents that moved on since the patch give no diff", () => {
		expect(createNewFileEditDiff(newFilePatch, "one\nchanged\n")).toBeNull();
		expect(createNewFileEditDiff(newFilePatch, "one\ntwo\nthree\n")).toBeNull();
		expect(createNewFileEditDiff(newFilePatch, "")).toBeNull();
	});
});
