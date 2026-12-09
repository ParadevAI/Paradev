import { expect, test } from "bun:test";
import { parseChecks, parseMove, parseTree } from "./report";

test("reads the move's steps and the diff report", () => {
	const log = [
		"STEP folders 17.8 bytes=3060000000",
		"STATUS added=1 kept_new_for=0",
		"STEP diff 13.7",
		"STEP upper 0.1 bytes=40000000",
		"MOVED total=32.0 drive_used=3600000000",
	].join("\n");
	const report = [
		"RESULT mode=new changed=900 upper=1197 whiteouts=4 conflicts=2 frozen=0 owned=0 equals_new=12 dpkg=0",
		"CONFLICT /etc/bash.bashrc",
		"CONFLICT /etc/ssl/certs/ca-certificates.crt",
		"UPPER /etc/bash.bashrc",
	].join("\n");
	expect(parseMove(log, report)).toEqual({
		foldersSeconds: 17.8,
		foldersBytes: 3_060_000_000,
		diffSeconds: 13.7,
		upperSeconds: 0.1,
		upperBytes: 40_000_000,
		totalSeconds: 32,
		driveUsed: 3_600_000_000,
		upperPaths: 1197,
		whiteouts: 4,
		frozen: 0,
		bundleOwned: 0,
		conflicts: ["/etc/bash.bashrc", "/etc/ssl/certs/ca-certificates.crt"],
	});
	expect(() => parseMove("STEP folders 1", report)).toThrow();
});

test("reads check lines and tree counts", () => {
	expect(
		parseChecks(
			"noise\nCHECK overlay PASS\nCHECK packages FAIL 811/812 cowsay",
		),
	).toEqual([
		{ name: "overlay", pass: true, detail: "" },
		{ name: "packages", pass: false, detail: "811/812 cowsay" },
	]);
	expect(parseTree("tree 12 3400\n")).toEqual({ count: 12, bytes: 3400 });
});
