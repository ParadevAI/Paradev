import { expect, test } from "bun:test";
import { mcpServerPluginKey } from "./mcpServerPluginKey";

test("a pdev server name matches its plugin name", () => {
	expect(mcpServerPluginKey("google_calendar")).toBe(
		mcpServerPluginKey("google-calendar"),
	);
});

test("a plain name stays as it is", () => {
	expect(mcpServerPluginKey("linear")).toBe("linear");
});
