import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

// Guards the bun patch on @shadcn/react (#11515, patches/README.md).
// patchedDependencies is keyed to an exact version, so a version bump silently
// drops the patch while everything still builds. If this fails after a bump,
// regenerate the patch per patches/README.md; do NOT delete the test.
describe("@shadcn/react message scroller small upward scroll patch", () => {
	const src = readFileSync(
		require.resolve("@shadcn/react/message-scroller", {
			paths: [import.meta.dir],
		}),
		"utf8",
	);

	test("keeps free scrolling when the reader stops within the follow threshold", () => {
		expect(src).toContain("D=u>L.current+Z");
		expect(src).toContain('(f.current!=="free-scrolling"||D)');
		expect(src).not.toContain(
			's.current&&!c.end&&f.current!=="settling-jump"&&f.current!=="anchored-to-message"',
		);
	});

	test("passes wheel events to userScrollIntent and ignores a downward wheel release", () => {
		expect(src).toContain('(f.current!=="following-bottom"||e?.type!=="wheel"||e.deltaY<=0)');
		expect(src).toContain("function _(v){O(v),l?.(v);}");
		expect(src).toContain("function V(v){O(v),o?.(v);}");
		expect(src).toContain("function U(v){De.has(v.key)&&O(v),r?.(v);}");
	});
});
