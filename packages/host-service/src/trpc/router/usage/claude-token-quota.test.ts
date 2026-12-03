import { describe, expect, test } from "bun:test";
import {
	createClaudeTokenQuotaReader,
	parseUnifiedRateLimitHeaders,
} from "./claude-token-quota";

describe("parseUnifiedRateLimitHeaders", () => {
	test("maps utilization fractions and reset seconds to windows", () => {
		const windows = parseUnifiedRateLimitHeaders(
			new Headers({
				"anthropic-ratelimit-unified-5h-utilization": "0.42",
				"anthropic-ratelimit-unified-5h-reset": "1796670000",
				"anthropic-ratelimit-unified-7d-utilization": "0.01",
				"anthropic-ratelimit-unified-status": "allowed",
			}),
		);
		expect(windows).toEqual([
			{
				id: "five_hour",
				label: "Session (5h)",
				usedPercent: 42,
				resetsAt: new Date(1796670000 * 1000),
			},
			{ id: "seven_day", label: "Weekly", usedPercent: 1, resetsAt: null },
		]);
	});
});

describe("createClaudeTokenQuotaReader", () => {
	test("probes once per interval unless the token changes or a refresh is forced", async () => {
		const probed: string[] = [];
		const read = createClaudeTokenQuotaReader(async (token) => {
			probed.push(token);
			return { status: "ok", statusDetail: null, windows: [] };
		}, 1_000);
		await read("/a", "t1", { now: 0 });
		await read("/a", "t1", { now: 500 });
		await read("/a", "t2", { now: 600 });
		await read("/a", "t2", { now: 700, forceRefresh: true });
		await read("/a", "t2", { now: 1_800 });
		expect(probed).toEqual(["t1", "t2", "t2", "t2"]);
	});
});
