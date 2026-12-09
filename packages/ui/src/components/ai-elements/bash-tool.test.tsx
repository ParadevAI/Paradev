import { describe, expect, it } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { BashTool } from "./bash-tool";

const ERROR_ICON = "text-red-500";

describe("BashTool", () => {
	it("shows an error for a failed call that has no exit code", () => {
		const html = renderToStaticMarkup(
			<BashTool command="bun run dev" state="output-error" />,
		);
		expect(html).toContain(ERROR_ICON);
	});

	it("shows an error for a non-zero exit code", () => {
		const html = renderToStaticMarkup(
			<BashTool command="false" exitCode={1} state="output-available" />,
		);
		expect(html).toContain(ERROR_ICON);
	});

	it("shows no error for a zero exit code", () => {
		const html = renderToStaticMarkup(
			<BashTool command="true" exitCode={0} state="output-available" />,
		);
		expect(html).not.toContain(ERROR_ICON);
	});
});
