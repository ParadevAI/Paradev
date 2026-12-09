import { describe, expect, it } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { getHostPrefix, HOST_ICONS, HostIcon } from "./HostIcon";

describe("HostIcon", () => {
	it("renders each icon in the selected color with an offline strike-through", () => {
		for (const icon of Object.keys(HOST_ICONS) as Array<
			keyof typeof HOST_ICONS
		>) {
			const online = renderToStaticMarkup(
				<HostIcon icon={icon} color="#123456" />,
			);
			const offline = renderToStaticMarkup(
				<HostIcon icon={icon} color="#123456" offline />,
			);
			expect(online).toContain("color:#123456");
			expect(online).not.toContain('d="M3 3 21 21"');
			expect(offline).toContain('d="M3 3 21 21"');
		}
	});
	it("renders initials from one or two words", () => {
		expect(getHostPrefix("")).toBe("");
		expect(getHostPrefix("! ! third")).toBe("");
		expect(
			renderToStaticMarkup(
				<HostIcon icon="prefix" hostName={'HOME "Lenovo"'} />,
			),
		).toContain(">HL</text>");
		expect(
			renderToStaticMarkup(<HostIcon icon="prefix" hostName="alexander" />),
		).toContain(">A</text>");
		expect(
			renderToStaticMarkup(
				<HostIcon icon="prefix" hostName="home lenovo" offline />,
			),
		).toContain('d="M3 3 21 21"');
	});
});
