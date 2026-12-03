import { describe, expect, test } from "bun:test";
import { LoaderCircle } from "lucide-react";
import { renderToStaticMarkup } from "react-dom/server";
import { LuLoaderCircle } from "react-icons/lu";
import { SpinningIcon } from "./SpinningIcon";

const svgOf = (html: string) => html.slice(html.indexOf("<svg"));

describe("SpinningIcon", () => {
	test("puts the classes on the wrapper and keeps each icon's own stroke width", () => {
		for (const icon of [LuLoaderCircle, LoaderCircle]) {
			const html = renderToStaticMarkup(
				<SpinningIcon icon={icon} className="size-3 animate-spin" />,
			);
			expect(html).toStartWith(
				'<span data-slot="spinning-icon" class="block shrink-0 size-3 animate-spin">',
			);
			expect(svgOf(html)).toContain('stroke-width="2"');
		}
	});

	test("passes a given stroke width to the icon", () => {
		const html = renderToStaticMarkup(
			<SpinningIcon
				icon={LuLoaderCircle}
				strokeWidth={1.5}
				className="size-3"
			/>,
		);
		expect(svgOf(html)).toContain('stroke-width="1.5"');
	});
});
