import { afterAll, describe, expect, it } from "bun:test";
import { spawnSync } from "node:child_process";
import {
	mkdirSync,
	mkdtempSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeHostWrapper } from "./host-wrapper";

describe("writeHostWrapper", () => {
	const prefix = realpathSync(mkdtempSync(join(tmpdir(), "superset-host-")));
	afterAll(() => rmSync(prefix, { recursive: true, force: true }));

	it("runs the bundled node when started through Homebrew's chain of links", () => {
		const keg = join(prefix, "Cellar", "paradev", "1.0.0");
		const libexec = join(keg, "libexec");
		mkdirSync(join(libexec, "bin"), { recursive: true });
		mkdirSync(join(libexec, "lib"), { recursive: true });
		writeHostWrapper(join(libexec, "bin"));
		writeFileSync(
			join(libexec, "lib", "node"),
			'#!/bin/sh\necho "$NODE_PATH"\necho "$@"\n',
			{ mode: 0o755 },
		);
		mkdirSync(join(keg, "bin"));
		symlinkSync(
			"../libexec/bin/superset-host",
			join(keg, "bin", "superset-host"),
		);
		mkdirSync(join(prefix, "bin"));
		symlinkSync(
			"../Cellar/paradev/1.0.0/bin/superset-host",
			join(prefix, "bin", "superset-host"),
		);

		// A link to the whole `bin/` directory, as well as links to the file.
		symlinkSync(join(libexec, "bin"), join(prefix, "linked-bin"));

		for (const dir of ["bin", "linked-bin"]) {
			const result = spawnSync(join(prefix, dir, "superset-host"), [
				"--version",
			]);

			expect(result.stderr.toString()).toBe("");
			expect(result.stdout.toString().split("\n")).toEqual([
				join(libexec, "lib", "node_modules"),
				`${join(libexec, "lib", "host-service.js")} --version`,
				"",
			]);
		}
	});

	it("keeps a custom migrations directory when a versioned host starts", () => {
		const root = join(prefix, ".paradev-cli/releases/1.2.3-abcdef");
		mkdirSync(join(root, "bin"), { recursive: true });
		mkdirSync(join(root, "lib"));
		writeHostWrapper(join(root, "bin"));
		writeFileSync(
			join(root, "lib/node"),
			'#!/bin/sh\necho "$HOST_MIGRATIONS_FOLDER"\n',
			{ mode: 0o755 },
		);
		for (const folder of ["", "/custom path"]) {
			const result = spawnSync(join(root, "bin/superset-host"), [], {
				env: { ...process.env, HOST_MIGRATIONS_FOLDER: folder },
			});
			expect(result.stdout.toString().trim()).toBe(
				folder || join(root, "share/migrations"),
			);
		}
	});
});
