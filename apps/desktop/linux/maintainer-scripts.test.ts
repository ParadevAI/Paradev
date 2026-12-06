// biome-ignore-all lint/suspicious/noTemplateCurlyInString: ${executable} is an electron-builder template placeholder
import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const upstreamDir = dirname(
	createRequire(
		createRequire(import.meta.url).resolve("electron-builder"),
	).resolve("app-builder-lib/templates/linux/after-install.tpl"),
);

const REPLACED_UPSTREAM_LINES: Record<string, string[]> = {
	"after-install.tpl": [
		"if apparmor_status --enabled > /dev/null 2>&1; then",
		"  APPARMOR_PROFILE_TARGET='/etc/apparmor.d/${executable}'",
	],
	"after-remove.tpl": [
		"APPARMOR_PROFILE_DEST='/etc/apparmor.d/${executable}'",
		'if [ -f "$APPARMOR_PROFILE_DEST" ]; then',
	],
};

function upstreamLinesMissingFrom(ours: string[], upstream: string[]) {
	const missing: string[] = [];
	let next = 0;
	for (const line of upstream) {
		const found = ours.indexOf(line, next);
		if (found === -1) missing.push(line);
		else next = found + 1;
	}
	return missing;
}

describe("deb maintainer scripts", () => {
	for (const [name, replaced] of Object.entries(REPLACED_UPSTREAM_LINES)) {
		it(`${name} differs from electron-builder's only where we changed it`, () => {
			const upstream = readFileSync(join(upstreamDir, name), "utf8");
			const ours = readFileSync(join(import.meta.dir, name), "utf8");
			const missing = upstreamLinesMissingFrom(
				ours.split("\n"),
				upstream.split("\n"),
			);
			if (missing.join("\n") !== replaced.join("\n")) {
				throw new Error(
					`apps/desktop/linux/${name} no longer matches electron-builder's copy outside REPLACED_UPSTREAM_LINES. Merge ${join(upstreamDir, name)} into it, then update REPLACED_UPSTREAM_LINES.\nUpstream lines missing from ours:\n${missing.join("\n")}`,
				);
			}
			expect(missing).toEqual(replaced);
		});
	}
});
