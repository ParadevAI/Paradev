import { expect, it } from "bun:test";
import { buildOptions, loadConfig } from "@superset/cli-framework";

it("keeps css-tree and the build-time babel out of the compiled CLI", async () => {
	const build = await Bun.build({
		...(await buildOptions(await loadConfig(import.meta.dir))),
		target: "bun",
		metafile: true,
	});
	expect(build.success).toBe(true);
	const inputs = Object.keys(build.metafile?.inputs ?? {});
	expect(inputs.length).toBeGreaterThan(0);
	expect(
		inputs.filter((path) =>
			/node_modules\/(css-tree|mdn-data|@babel\/core)\//.test(path),
		),
	).toEqual([]);
});
