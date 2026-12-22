import { describe, expect, test } from "bun:test";
import { ghInstallRoute } from "./useGhCliInstall";

describe("ghInstallRoute", () => {
	test("waits while Homebrew detection runs off macOS, so Homebrew users are not sent to the website", () => {
		expect(
			ghInstallRoute({
				isMac: false,
				brew: { pending: true, installed: undefined },
			}),
		).toBe("pending");
	});

	test("uses the in-app installer on macOS or with Homebrew, and the website otherwise", () => {
		expect(
			ghInstallRoute({
				isMac: true,
				brew: { pending: true, installed: undefined },
			}),
		).toBe("dialog");
		expect(
			ghInstallRoute({
				isMac: false,
				brew: { pending: false, installed: true },
			}),
		).toBe("dialog");
		expect(
			ghInstallRoute({
				isMac: false,
				brew: { pending: false, installed: false },
			}),
		).toBe("website");
		expect(
			ghInstallRoute({
				isMac: false,
				brew: { pending: false, installed: undefined },
			}),
		).toBe("website");
	});
});
