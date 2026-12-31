import { describe, expect, it } from "bun:test";
import { act, render } from "@testing-library/react";
import { lazyPane } from "./lazyPane";

function Pane({ label }: { label: string }) {
	return <span>{label}</span>;
}

describe("lazyPane", () => {
	it("renders the pane after one load shared with preload", async () => {
		let loads = 0;
		const LazyPane = lazyPane(async () => {
			loads++;
			return Pane;
		});

		LazyPane.preload();
		LazyPane.preload();
		const view = await act(async () => render(<LazyPane label="diff" />));

		expect(view.container.textContent).toBe("diff");
		expect(loads).toBe(1);
	});

	it("loads again after a failed load", async () => {
		let loads = 0;
		const LazyPane = lazyPane(async () => {
			loads++;
			if (loads === 1) throw new Error("chunk missing");
			return Pane;
		});

		LazyPane.preload();
		await Promise.resolve();
		await Promise.resolve();
		const view = await act(async () => render(<LazyPane label="file" />));

		expect(view.container.textContent).toBe("file");
		expect(loads).toBe(2);
	});
});
