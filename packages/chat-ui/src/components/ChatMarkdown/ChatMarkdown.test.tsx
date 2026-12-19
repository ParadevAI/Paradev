import { afterAll, describe, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { Profiler } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { useIsCodeFenceIncomplete } from "streamdown";
import { ChatMarkdown } from "./ChatMarkdown";

const alreadyRegistered = GlobalRegistrator.isRegistered;
if (!alreadyRegistered) GlobalRegistrator.register();
(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
const { act, cleanup, render: mount } = await import("@testing-library/react");
afterAll(async () => {
	cleanup();
	if (!alreadyRegistered) await GlobalRegistrator.unregister();
});

function render(markdown: string): string {
	return renderToStaticMarkup(<ChatMarkdown>{markdown}</ChatMarkdown>);
}

describe("ChatMarkdown", () => {
	test("shows a link whose URL is still streaming as its label only", () => {
		const html = render("See [the docs](https://exa");
		expect(html).toContain("See the docs");
		expect(html).not.toContain("[blocked]");
		expect(html).not.toContain("<a");
	});

	test("renders a finished link", () => {
		expect(render("See [the docs](https://example.com)")).toContain(
			'href="https://example.com/"',
		);
	});
});

describe("images in agent markdown", () => {
	test("a remote image waits for a click and names its host", async () => {
		const view = mount(
			<ChatMarkdown complete>
				{"![chart](https://img.example.com/c.png?d=secret)"}
			</ChatMarkdown>,
		);
		expect(view.container.querySelector("img")).toBeNull();
		expect(view.container.textContent).toContain("img.example.com");
		const button = view.getByRole("button", { name: "Load image" });
		await act(async () => {
			button.click();
		});
		expect(view.container.querySelector("img")?.getAttribute("src")).toBe(
			"https://img.example.com/c.png?d=secret",
		);
		view.unmount();
	});

	test("a raw HTML image waits for a click and its picture source is dropped", async () => {
		const view = mount(
			<ChatMarkdown complete>
				{
					'<picture><source srcset="https://a.example.com/x.png"><img src="https://b.example.com/y.png"></picture>'
				}
			</ChatMarkdown>,
		);
		expect(view.container.querySelector("source")).toBeNull();
		expect(view.container.querySelector("img")).toBeNull();
		expect(view.container.textContent).toContain("b.example.com");
		await act(async () => {
			view.getByRole("button", { name: "Load image" }).click();
		});
		expect(view.container.querySelector("img")?.getAttribute("src")).toBe(
			"https://b.example.com/y.png",
		);
		expect(view.container.innerHTML).not.toContain("a.example.com");
		view.unmount();
	});

	test("a local image never carries a remote srcset", () => {
		const html = render(
			'<img src="./shot.png" srcset="https://c.example.com/z.png 2x">',
		);
		expect(html).toMatch(/<img[^>]*src="\/shot.png"/);
		expect(html).not.toContain("c.example.com");
	});

	test("a workspace-relative image renders at once", () => {
		expect(render("![shot](./shot.png)")).toMatch(/<img[^>]*src="\/shot.png"/);
	});
});

describe("the code fence gate", () => {
	const seen: boolean[] = [];
	function Fence() {
		seen.push(useIsCodeFenceIncomplete());
		return null;
	}
	const renderFence = (markdown: string) =>
		renderToStaticMarkup(
			<ChatMarkdown components={{ code: Fence }}>{markdown}</ChatMarkdown>,
		);

	test("tells a block renderer whether its fence has closed", () => {
		seen.length = 0;
		renderFence("```mermaid\ngraph LR; A-->B\n");
		renderFence("```mermaid\ngraph LR; A-->B\n```\n");
		expect(seen).toEqual([true, false]);
	});
});

test("a settled block commits once when it mounts", async () => {
	let commits = 0;
	const view = mount(<div />);
	await act(async () => {
		view.rerender(
			<Profiler id="block" onRender={() => commits++}>
				<ChatMarkdown>{"Some **settled** text."}</ChatMarkdown>
			</Profiler>,
		);
		await new Promise((done) => setTimeout(done, 0));
	});
	expect(view.container.textContent).toContain("Some settled text.");
	expect(commits).toBe(1);
});
