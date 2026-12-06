import { describe, expect, it } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import {
	PromptInputActionMenu,
	PromptInputActionMenuTrigger,
} from "./prompt-input";

function renderTrigger(children?: React.ReactNode) {
	return renderToStaticMarkup(
		<PromptInputActionMenu>
			<PromptInputActionMenuTrigger>{children}</PromptInputActionMenuTrigger>
		</PromptInputActionMenu>,
	);
}

describe("PromptInputActionMenuTrigger", () => {
	it("names the icon-only trigger", () => {
		expect(renderTrigger()).toContain('aria-label="More actions"');
	});

	it("keeps the name of a numeric child", () => {
		const html = renderTrigger(0);
		expect(html).not.toContain("aria-label");
		expect(html).toContain(">0</button>");
	});
});
