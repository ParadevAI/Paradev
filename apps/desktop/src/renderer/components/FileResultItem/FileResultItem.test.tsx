import {
	afterAll,
	afterEach,
	beforeAll,
	describe,
	expect,
	test,
} from "bun:test";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

// The file-icon URL resolves against location.href, which happy-dom leaves at
// about:blank — not a base a relative URL can be parsed against.
const happyDom = (
	globalThis as { happyDOM?: { setURL: (url: string) => void } }
).happyDOM;
const originalHref = globalThis.location?.href;
beforeAll(() => happyDom?.setURL("http://localhost:5173/"));
afterAll(() => {
	if (originalHref) happyDom?.setURL(originalHref);
});

const { cleanup, render } = await import("@testing-library/react");
const { Command, CommandList } = await import("@superset/ui/command");
const { FileResultItem } = await import("./FileResultItem");

function renderInCommand(children: React.ReactNode) {
	return render(
		<Command shouldFilter={false}>
			<CommandList>{children}</CommandList>
		</Command>,
	);
}

afterEach(cleanup);
describe("FileResultItem", () => {
	test("names the file from the tail of the relative path", () => {
		const { container } = renderInCommand(
			<FileResultItem
				value="a"
				relativePath="./apps/desktop/src/main/index.ts"
				onSelect={() => {}}
			/>,
		);

		expect(container.textContent).toContain("index.ts");
		expect(container.textContent).toContain("./apps/desktop/src/main/index.ts");
	});

	test("falls back to the whole path when it has no separator", () => {
		const { container } = renderInCommand(
			<FileResultItem value="a" relativePath="README.md" onSelect={() => {}} />,
		);

		expect(container.textContent).toContain("README.md");
	});

	test("shows the detail and the preview row when a match supplies them", () => {
		const { container } = renderInCommand(
			<FileResultItem
				value="a"
				relativePath="plans/design.md"
				detail=":87"
				preview={<code>the matched line</code>}
				onSelect={() => {}}
			/>,
		);

		expect(container.textContent).toContain("plans/design.md:87");
		expect(container.querySelector("code")?.textContent).toBe(
			"the matched line",
		);
	});

	test("leaves the row alone when there is no preview", () => {
		const { container } = renderInCommand(
			<FileResultItem
				value="a"
				relativePath="plans/design.md"
				onSelect={() => {}}
			/>,
		);

		expect(container.querySelector("code")).toBeNull();
		expect(container.textContent).not.toContain(":");
	});
});
