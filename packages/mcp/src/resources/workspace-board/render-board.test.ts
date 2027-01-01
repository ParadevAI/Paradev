import { expect, test } from "bun:test";
import { renderBoard as sourceRenderBoard } from "./render-board";

const renderBoard: typeof sourceRenderBoard = new Function(
	`return ${sourceRenderBoard.toString()}`,
)();

const NOW = Date.parse("2026-01-10T12:00:00Z");
const relative = new Intl.RelativeTimeFormat(undefined, {
	numeric: "auto",
	style: "narrow",
});
const minutesAgo = (minutes: number) =>
	new Date(NOW - minutes * 60_000).toISOString();

test("groups by project, most recently active first", () => {
	const html = renderBoard(
		{
			structuredContent: {
				result: [
					{
						id: "1",
						hostId: "mac-mini",
						projectName: "paradev",
						name: "Fix <login>",
						branch: "fix-login",
						worktreeExists: true,
						lastActivityAt: null,
						updatedAt: 0,
						createdAt: minutesAgo(120),
					},
					{
						id: "2",
						hostId: "mac-mini",
						projectName: "paradev",
						name: "Docs",
						branch: "docs",
						worktreeExists: false,
						lastActivityAt: minutesAgo(5),
					},
					{
						id: "3",
						name: "Cloud box",
						branch: "main",
						status: "awake",
						agentStatusAt: minutesAgo(1),
					},
					{
						id: "4",
						name: "Booting",
						branch: "main",
						status: "provisioning",
						createdAt: minutesAgo(600),
					},
				],
			},
		},
		NOW,
	);

	expect(html).toContain('<span class="count">4 in 2 projects</span>');
	expect(html.indexOf(">Cloud<")).toBeLessThan(html.indexOf(">paradev<"));
	expect(html.indexOf(">Docs<")).toBeLessThan(
		html.indexOf("Fix &lt;login&gt;"),
	);
	expect(html.match(/<li class="row">/g)).toHaveLength(4);
	expect(html).not.toContain("mac-mini");
	expect(html).toContain('<span class="branch">fix-login</span>');
	expect(html).toContain('<span data-tone="danger">missing</span>');
	expect(html).toContain(
		`<span data-tone="neutral">${relative.format(-2, "hour")}</span>`,
	);
	expect(html).toContain(
		'<span class="dot" data-tone="success" role="img" aria-label="awake"></span>',
	);
	expect(html).toContain(
		`<span data-tone="success">${relative.format(-1, "minute")}</span>`,
	);
	expect(html).toContain('class="wave"');
	expect(html).toContain('<span data-tone="neutral">provisioning</span>');
});

test("hides rows after the third in a project behind Show more", () => {
	const html = renderBoard({
		structuredContent: {
			result: [1, 2, 3, 4, 5].map((id) => ({
				id: String(id),
				projectName: "🚀 launch",
				name: `Workspace ${id}`,
			})),
		},
	});

	expect(html.match(/<li class="row">/g)).toHaveLength(3);
	expect(html.match(/<li class="row" hidden>/g)).toHaveLength(2);
	expect(html).toContain("data-more>Show 2 more</button>");
	expect(html).toContain('<span class="count">5</span></header>');
	expect(html).toContain('<span class="tile" aria-hidden="true">🚀</span>');
});

test("shows the tool error instead of an empty board", () => {
	const html = renderBoard({
		isError: true,
		content: [{ type: "text", text: "Host <offline>" }],
	});

	expect(html).toBe('<p class="error">Host &lt;offline&gt;</p>');
	expect(renderBoard({ structuredContent: { result: [] } })).toBe(
		'<p class="empty">No workspaces</p>',
	);
});

test("says how many of the total it shows", () => {
	const html = renderBoard({
		structuredContent: { total: 120, result: [{ id: "1", status: "awake" }] },
	});

	expect(html).toContain('<span class="count">1 of 120</span></header>');
});

test("orders cloud workspaces by agent activity, not by the last write", () => {
	const html = renderBoard({
		structuredContent: {
			result: [
				{ name: "renamed", createdAt: minutesAgo(90), updatedAt: NOW },
				{ name: "active", agentStatusAt: minutesAgo(5), updatedAt: 0 },
			].map((row) => ({ ...row, status: "asleep" })),
		},
	});

	expect(html.indexOf(">active<")).toBeLessThan(html.indexOf(">renamed<"));
});

test("explains a result that arrived without its rows", () => {
	for (const toolResult of [null, { content: [] }, { structuredContent: {} }]) {
		expect(renderBoard(toolResult)).toContain("has not reached this card");
	}
});
