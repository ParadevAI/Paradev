import { describe, expect, it } from "bun:test";
import {
	HOST_ICON_NAMES,
	isHostIconName,
} from "@superset/shared/host-appearance";
import { renderToStaticMarkup } from "react-dom/server";
import { getHostPrefix, HostIcon } from "./HostIcon";

const STRIKE = 'd="M3 3 21 21"';

describe("HostIcon", () => {
	it("reserves the cloud glyph for cloud workspaces", () => {
		expect(isHostIconName("cloud")).toBe(false);
	});

	it("draws every icon in the chosen color and strikes it when offline", () => {
		for (const icon of HOST_ICON_NAMES) {
			const online = renderToStaticMarkup(
				<HostIcon icon={icon} color="#123456" hostName="Home Lenovo" />,
			);
			const offline = renderToStaticMarkup(
				<HostIcon icon={icon} color="#123456" hostName="Home Lenovo" offline />,
			);
			expect(online).toContain("color:#123456");
			expect(online).not.toContain(STRIKE);
			expect(offline).toContain(STRIKE);
		}
	});

	it("inherits the text color when no color is set", () => {
		expect(renderToStaticMarkup(<HostIcon icon={null} />)).not.toContain(
			"color:",
		);
	});

	it("takes initials from the first two words of the host name", () => {
		expect(getHostPrefix('HOME "Lenovo" third')).toBe("HL");
		expect(getHostPrefix("alexander")).toBe("A");
		expect(getHostPrefix("! !")).toBe("");
	});

	it("draws the monitor when the host name has no initials", () => {
		expect(
			renderToStaticMarkup(<HostIcon icon="prefix" hostName="!!" />),
		).not.toContain("<text");
	});
});
