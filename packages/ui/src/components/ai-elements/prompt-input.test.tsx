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

	it("keeps the default name when aria-label is undefined", () => {
		const html = renderToStaticMarkup(
			<PromptInputActionMenu>
				<PromptInputActionMenuTrigger aria-label={undefined} />
			</PromptInputActionMenu>,
		);
		expect(html).toContain('aria-label="More actions"');
	});

	it("uses the caller's name", () => {
		const html = renderToStaticMarkup(
			<PromptInputActionMenu>
				<PromptInputActionMenuTrigger aria-label="Attach" />
			</PromptInputActionMenu>,
		);
		expect(html).toContain('aria-label="Attach"');
	});
});
