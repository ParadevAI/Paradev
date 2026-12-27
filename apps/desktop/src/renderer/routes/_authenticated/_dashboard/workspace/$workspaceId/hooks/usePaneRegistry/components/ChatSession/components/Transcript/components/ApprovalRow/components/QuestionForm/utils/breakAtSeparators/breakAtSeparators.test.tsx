import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { breakAtSeparators } from "./breakAtSeparators";

test("adds a break point after each URL separator and keeps the text", () => {
	const html = renderToStaticMarkup(
		<span>{breakAtSeparators("https://a.example/v1?x=1")}</span>,
	);
	expect(html).toBe(
		"<span>https:<wbr/>/<wbr/>/<wbr/>a.<wbr/>example/<wbr/>v1?<wbr/>x=<wbr/>1</span>",
	);
});
