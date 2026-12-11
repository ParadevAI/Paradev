import { expect, test } from "bun:test";
import { bucketDiff } from "./tree-buckets";

test("names the buckets whose entries, bytes or digest differ, and only those", () => {
	const golden = "a\t1\t10\tx\n.cache/pw\t3\t300\ty\n";
	const copy = "a\t1\t10\tx\n.cache/pw\t4\t10603\tz\nnew\t1\t5\tw\n";
	expect(bucketDiff(golden, copy)).toBe(
		".cache/pw (entries 3->4, bytes 300->10603), new (entries 0->1, bytes 0->5)",
	);
	expect(bucketDiff(golden, golden)).toBe("no bucket");
});
