import { expect, test } from "bun:test";
import { CANONICAL_URLS, COMPANY } from "@superset/shared/constants";
import { pageMarkdown } from "./page-markdown";

test("renders callouts, cards and tabs as Markdown", () => {
	const source = [
		"## Get Help [#get-help]",
		"",
		'<Callout type="warn">',
		"  Keep the key secret. See [setup](/install).",
		"</Callout>",
		"",
		"<Cards>",
		'  <Card icon="<MessageCircle />" title="Discord" href="COMPANY.DISCORD_URL">',
		"    The fastest way to get answers.",
		"  </Card>",
		"",
		`  <Card title="Issues" href="\`\${COMPANY.GITHUB_URL}/issues\`" />`,
		"</Cards>",
		"",
		'<Tabs items="[&#x22;npm&#x22;, &#x22;bun&#x22;]">',
		'  <Tab value="npm">',
		"    ```bash",
		"    npm install x",
		"    ```",
		"  </Tab>",
		"</Tabs>",
		"",
		"Mail {COMPANY.SUPPORT_EMAIL}.",
	].join("\n");
	expect(pageMarkdown(source)).toBe(
		[
			"## Get Help",
			"",
			`> **Warning:** Keep the key secret. See [setup](${CANONICAL_URLS.DOCS}/install).`,
			"",
			`- [Discord](${COMPANY.DISCORD_URL}): The fastest way to get answers.`,
			"",
			`- [Issues](${COMPANY.GITHUB_URL}/issues)`,
			"",
			"**npm**",
			"",
			"```bash",
			"npm install x",
			"```",
			"",
			`Mail ${COMPANY.SUPPORT_EMAIL}.`,
		].join("\n"),
	);
});

test("renders a CLI command with its arguments and options as tables", () => {
	const source = [
		"<Command",
		'  name="paradev tasks get <idOrSlug>"',
		'  args="[',
		"  	{ name: &#x22;idOrSlug&#x22;, required: true, description: &#x22;Task ID or slug.&#x22; },",
		'  ]"',
		'  options="[',
		"  	{ flag: &#x22;--tracker <superset|linear>&#x22;, description: &#x22;Override the tracker.&#x22; },",
		'  ]"',
		'  humanColumns="[&#x22;SLUG&#x22;, &#x22;TITLE&#x22;]"',
		'  quiet="task IDs"',
		">",
		"  Get a task.",
		"",
		"  <CommandReturns>",
		"    The task.",
		"  </CommandReturns>",
		"</Command>",
	].join("\n");
	expect(pageMarkdown(source)).toBe(
		[
			"#### `paradev tasks get <idOrSlug>`",
			"",
			"Get a task.",
			"",
			"**Returns**",
			"",
			"The task.",
			"",
			"**Arguments**",
			"",
			"| Name | Description |",
			"| --- | --- |",
			"| `<idOrSlug>` (required) | Task ID or slug. |",
			"",
			"**Options**",
			"",
			"| Flag | Description |",
			"| --- | --- |",
			"| `--tracker <superset\\|linear>` | Override the tracker. |",
			"",
			"Human mode: table with `SLUG`, `TITLE`.",
			"",
			"`--quiet`: task IDs.",
		].join("\n"),
	);
});

test("removes heading anchors from prose and keeps them in code", () => {
	const example = "```md\n## Get Help [#get-help]\n```";
	expect(pageMarkdown(`## Get Help [#get-help]\n\n${example}`)).toBe(
		`## Get Help\n\n${example}`,
	);
});

test("removes the anchor of a heading that holds inline code", () => {
	expect(
		pageMarkdown(
			"## Use `bun` [#use]\n\nRun `x` [#kept] here.\n\n## `a` and `[#b]` [#c]\n\n## End ` [#d]`",
		),
	).toBe(
		"## Use `bun`\n\nRun `x` [#kept] here.\n\n## `a` and `[#b]`\n\n## End ` [#d]`",
	);
});
