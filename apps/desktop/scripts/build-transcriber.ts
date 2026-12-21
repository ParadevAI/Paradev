import { resolve } from "node:path";
import { buildSwiftHelper } from "./swift-helper";

const desktopDir = resolve(import.meta.dirname, "..");

// Without the helper, dictation falls back to the API's transcription.
buildSwiftHelper({
	label: "transcriber",
	source: resolve(desktopDir, "native/transcriber/main.swift"),
	// Embedded so TCC finds a usage description when the helper asks itself.
	infoPlist: resolve(desktopDir, "native/transcriber/Info.plist"),
	outfile: resolve(desktopDir, "dist/resources/bin/superset-transcriber"),
	buildScript: import.meta.filename,
});
