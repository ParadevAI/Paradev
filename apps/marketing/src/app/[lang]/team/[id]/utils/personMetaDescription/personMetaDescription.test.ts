import { expect, test } from "bun:test";
import { getAllPeople } from "@/lib/people";
import { personMetaDescription } from "./personMetaDescription";

test("each team member gets a search description that names Paradev once", () => {
	const descriptions = getAllPeople().map(personMetaDescription);
	for (const description of descriptions) {
		expect(description.length).toBeGreaterThanOrEqual(130);
		expect(description.length).toBeLessThanOrEqual(160);
		expect(description.match(/\bParadev\b/g)).toHaveLength(1);
	}
	expect(new Set(descriptions).size).toBe(descriptions.length);
});
