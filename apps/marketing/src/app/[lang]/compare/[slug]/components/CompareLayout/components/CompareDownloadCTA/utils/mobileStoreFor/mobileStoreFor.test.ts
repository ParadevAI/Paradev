import { describe, expect, test } from "bun:test";
import { mobileStoreFor } from "./mobileStoreFor";

const IPHONE =
	"Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const IPAD_DESKTOP_MODE =
	"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
const ANDROID =
	"Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";

describe("mobileStoreFor", () => {
	test("sends iPhone to the App Store", () => {
		expect(mobileStoreFor(IPHONE)).toBe("app_store");
	});

	test("sends an iPad in desktop mode to the App Store", () => {
		expect(mobileStoreFor(IPAD_DESKTOP_MODE, 5)).toBe("app_store");
	});

	test("sends Android to Google Play", () => {
		expect(mobileStoreFor(ANDROID)).toBe("google_play");
	});

	test("gives a Mac with no touch screen no store", () => {
		expect(mobileStoreFor(IPAD_DESKTOP_MODE, 0)).toBeNull();
	});
});
