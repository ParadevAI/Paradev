import { describe, expect, test } from "bun:test";
import { LoaderCircle } from "lucide-react";
import { renderToStaticMarkup } from "react-dom/server";
import { LuLoaderCircle } from "react-icons/lu";
import { SpinningIcon } from "./SpinningIcon";

const render = (element: React.ReactElement) => {
	const html = renderToStaticMarkup(element);
	const at = html.indexOf("<svg");
	return { span: html.slice(0, at), svg: html.slice(at) };
};

describe("SpinningIcon", () => {
	test("puts the classes on the wrapper and keeps each icon's own stroke width", () => {
		for (const icon of [LuLoaderCircle, LoaderCircle]) {
			const { span, svg } = render(
				<SpinningIcon icon={icon} className="size-3 animate-spin" />,
			);
			expect(span).toBe(
				'<span data-slot="spinning-icon" class="block shrink-0 size-3 animate-spin">',
			);
			expect(svg).toMatch(/class="[^"]*size-full/);
			expect(svg).toContain('stroke-width="2"');
		}
	});

	test("passes a given stroke width to the icon", () => {
		const { svg } = render(
			<SpinningIcon
				icon={LuLoaderCircle}
				strokeWidth={1.5}
				className="size-3"
			/>,
		);
		expect(svg).toContain('stroke-width="1.5"');
	});

	test("without a size class it keeps the icon's own size", () => {
		const lucide = render(
			<SpinningIcon icon={LoaderCircle} className="animate-spin" />,
		);
		expect(lucide.span).toContain('class="block shrink-0 w-fit animate-spin"');
		expect(lucide.svg).toContain('width="24" height="24"');
		expect(lucide.svg).not.toContain("size-full");
		const reactIcons = render(<SpinningIcon icon={LuLoaderCircle} />);
		expect(reactIcons.svg).toContain('height="1em" width="1em"');
	});

	test("a lone height keeps the icon's own width", () => {
		const { span, svg } = render(
			<SpinningIcon icon={LoaderCircle} className="h-4 animate-spin" />,
		);
		expect(span).toContain('class="block shrink-0 w-fit h-4 animate-spin"');
		expect(svg).toMatch(/class="[^"]*h-full"/);
		expect(svg).not.toContain("w-full");
		expect(svg).toContain('width="24"');
	});

	test("a labelled spinner is an image with that name and hides its svg", () => {
		const { span, svg } = render(
			<SpinningIcon icon={LuLoaderCircle} aria-label="Loading" />,
		);
		expect(span).toContain('role="img"');
		expect(span).toContain('aria-label="Loading"');
		expect(svg).toContain('aria-hidden="true"');
	});

	test("a given role wins over the image role", () => {
		const { span } = render(
			<SpinningIcon icon={LoaderCircle} role="status" aria-label="Loading" />,
		);
		expect(span).toContain('role="status"');
	});

	test("a decorative spinner leaves the svg's own accessibility as it was", () => {
		for (const icon of [LuLoaderCircle, LoaderCircle]) {
			const { span, svg } = render(<SpinningIcon icon={icon} />);
			const bare = renderToStaticMarkup(
				(() => {
					const Icon = icon;
					return <Icon />;
				})(),
			);
			expect(span).not.toContain("role=");
			expect(svg.includes('aria-hidden="true"')).toBe(
				bare.includes('aria-hidden="true"'),
			);
		}
	});
});
