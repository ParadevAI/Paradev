import { describe, expect, it } from "bun:test";
import { pickChipLayout } from "./pickChipLayout";

const widths = {
	repoFull: 120,
	repoCompact: 20,
	pullRequest: 60,
	moreForPullRequests: 26,
	moreForAll: 26,
};

describe("pickChipLayout", () => {
	it("steps from full chips to compact chips to a +N chip as room runs out", () => {
		expect(pickChipLayout(188, widths)).toBe("full");
		expect(pickChipLayout(187, widths)).toBe("compact");
		expect(pickChipLayout(88, widths)).toBe("compact");
		expect(pickChipLayout(87, widths)).toBe("repo-and-more");
		expect(pickChipLayout(54, widths)).toBe("repo-and-more");
		expect(pickChipLayout(53, widths)).toBe("more");
		expect(pickChipLayout(0, widths)).toBe("more");
	});

	it("folds several repositories with no pull request into one +N chip when only that fits", () => {
		const reposOnly = {
			repoFull: 140,
			repoCompact: 34,
			pullRequest: 0,
			moreForPullRequests: 0,
			moreForAll: 26,
		};
		expect(pickChipLayout(140, reposOnly)).toBe("full");
		expect(pickChipLayout(34, reposOnly)).toBe("compact");
		expect(pickChipLayout(33, reposOnly)).toBe("more");
		expect(pickChipLayout(0, reposOnly)).toBe("more");
	});

	it("keeps a chip that is narrower than the +N chip", () => {
		const repoOnly = { ...widths, pullRequest: 0, moreForPullRequests: 0 };
		expect(pickChipLayout(119, repoOnly)).toBe("compact");
		expect(pickChipLayout(0, repoOnly)).toBe("compact");
	});
});
