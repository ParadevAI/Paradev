import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SUPPORTED_AGENTS, type Support } from "./agents";

const DOCS = readFileSync(
	join(
		import.meta.dir,
		"../../../../../../../../docs/content/docs/supported-agents.mdx",
	),
	"utf8",
);

const toSupport = (cell = ""): Support =>
	cell.startsWith("Yes")
		? "yes"
		: cell.startsWith("Partial")
			? "partial"
			: "no";

test("the table matches the docs", () => {
	const documented = Array.from(
		DOCS.matchAll(/^\| (.+?) \| ((?:Yes|No|Partial).*) \|$/gm),
		([, name = "", cells = ""]) => {
			const [status, resume, usage, quota] = cells.split(" | ").map(toSupport);
			return {
				name: name.replace(/\[(.+)\]\(.+\)/, "$1"),
				status,
				resume,
				usage,
				quota,
			};
		},
	);

	expect(documented).toHaveLength(SUPPORTED_AGENTS.length);
	for (const { name, ...support } of documented) {
		const agent = SUPPORTED_AGENTS.find((shown) => shown.name.startsWith(name));
		expect(agent, name).toMatchObject(support);
	}
});
