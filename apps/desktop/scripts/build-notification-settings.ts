import { resolve } from "node:path";
import { buildSwiftHelper } from "./swift-helper";

const desktopDir = resolve(import.meta.dirname, "..");

// Without the helper, the app plays the notification sound itself.
buildSwiftHelper({
	label: "notification-settings",
	source: resolve(desktopDir, "native/notification-settings/main.swift"),
	outfile: resolve(desktopDir, "dist/native/paradev-notification-settings"),
	buildScript: import.meta.filename,
});
