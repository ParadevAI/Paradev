import {
	extractTableDataFromElement,
	type TableData,
	tableDataToCSV,
	tableDataToMarkdown,
} from "streamdown";

export type TableCopyFormat = "markdown" | "csv";

const oneLine = (cell: string) => cell.replace(/\r?\n/g, "<br>");

/** CSV quotes a cell with line breaks; a Markdown row has no room for them. */
export function serializeTable(
	data: TableData,
	format: TableCopyFormat,
): string {
	if (format === "csv") return tableDataToCSV(data);
	return tableDataToMarkdown({
		headers: data.headers.map(oneLine),
		rows: data.rows.map((row) => row.map(oneLine)),
	});
}

/** The table as text: cells are their visible text, without markup. */
export function tableClipboardText(
	table: HTMLTableElement,
	format: TableCopyFormat,
): string {
	return serializeTable(extractTableDataFromElement(table), format);
}

export async function copyTable(table: HTMLTableElement) {
	const data = extractTableDataFromElement(table);
	const markdown = serializeTable(data, "markdown");
	if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
		const html = document.createElement("table");
		const header = html.createTHead().insertRow();
		for (const value of data.headers) {
			const cell = document.createElement("th");
			cell.textContent = value;
			header.append(cell);
		}
		const body = html.createTBody();
		for (const values of data.rows) {
			const row = body.insertRow();
			for (const value of values) row.insertCell().textContent = value;
		}
		try {
			await navigator.clipboard.write([
				new ClipboardItem({
					"text/plain": new Blob([markdown], { type: "text/plain" }),
					"text/html": new Blob([html.outerHTML], { type: "text/html" }),
				}),
			]);
			return;
		} catch {}
	}
	await navigator.clipboard.writeText(markdown);
}
