import { expect, test } from "bun:test";
import { buildBreadcrumbs } from "./buildBreadcrumbs";

const titles: Record<string, string> = {
	"/plugins/available": "Available Plugins",
	"/plugins/available/linear": "Linear",
	"/sdk/reference": "SDK Reference",
};

const build = (pageUrl: string) =>
	buildBreadcrumbs({
		baseUrl: "https://docs.example.com",
		homeName: "Docs",
		pageUrl,
		titleOf: (url) => titles[url],
	});

test("lists parent pages between the docs home and the page", () => {
	expect(build("/plugins/available/linear")).toEqual([
		{ name: "Docs", url: "https://docs.example.com/" },
		{
			name: "Available Plugins",
			url: "https://docs.example.com/plugins/available",
		},
		{
			name: "Linear",
			url: "https://docs.example.com/plugins/available/linear",
		},
	]);
});

test("skips parent folders that have no page", () => {
	expect(build("/sdk/reference").map((crumb) => crumb.name)).toEqual([
		"Docs",
		"SDK Reference",
	]);
});

test("the docs home has only itself", () => {
	expect(build("/")).toHaveLength(1);
});
