import { expect, test } from "bun:test";
import { GET } from "./route";

test("every crawler group states the content preferences", async () => {
	const groups = (await GET().text())
		.split(/\n\s*\n/)
		.filter((block) => /^User-Agent:/m.test(block));
	expect(groups.length).toBeGreaterThan(2);
	expect(groups[0]).toContain("User-Agent: *\n");
	for (const group of groups) {
		expect(group).toContain("Allow: /\n");
		expect(group).toContain(
			"Content-Signal: search=yes, ai-input=yes, ai-train=yes\nContent-Usage: search=y, ai-use=y, train-ai=y",
		);
	}
});
