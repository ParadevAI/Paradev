import { describe, expect, it } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { WebFetchTool } from "./web-fetch-tool";

const URL = "https://docs.github.com/en/rest";

describe("WebFetchTool", () => {
	it("treats a 2xx status other than 200 as success", () => {
		const html = renderToStaticMarkup(
			<WebFetchTool
				bytes={0}
				state="output-available"
				statusCode={204}
				url={URL}
			/>,
		);
		expect(html).not.toContain("Error");
		expect(html).toContain("0 B");
	});

	it("treats a finished call with no status code as success", () => {
		const html = renderToStaticMarkup(
			<WebFetchTool bytes={2048} state="output-available" url={URL} />,
		);
		expect(html).not.toContain("Failed");
		expect(html).toContain("2.0 KB");
	});

	it("shows the status code of a non-2xx response", () => {
		const html = renderToStaticMarkup(
			<WebFetchTool state="output-available" statusCode={404} url={URL} />,
		);
		expect(html).toContain("Error");
		expect(html).toContain("404");
	});

	it("shows Failed for an errored call with no status code", () => {
		const html = renderToStaticMarkup(
			<WebFetchTool state="output-error" url={URL} />,
		);
		expect(html).toContain("Failed");
	});

	it("strips only a leading www. from the hostname", () => {
		expect(
			renderToStaticMarkup(
				<WebFetchTool
					state="output-available"
					url="https://www.typescriptlang.org/docs"
				/>,
			),
		).toContain(">typescriptlang.org<");
		expect(
			renderToStaticMarkup(
				<WebFetchTool
					state="output-available"
					url="https://cdn.www.example.org/file"
				/>,
			),
		).toContain(">cdn.www.example.org<");
	});
});
