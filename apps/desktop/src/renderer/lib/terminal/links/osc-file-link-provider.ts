import type { IBufferCell, ILink, ILinkProvider, Terminal } from "@xterm/xterm";
import { splitFileLocation } from "renderer/lib/fileLocation";
import type { TerminalLinkResolver } from "./link-resolver";
import type { DetectedLink } from "./local-link-detector";

// xterm has no public API for the target of an OSC 8 hyperlink.
interface TerminalInternals {
	_core?: {
		_oscLinkService?: {
			getLinkData(linkId: number): { uri: string } | undefined;
		};
	};
}

interface CellInternals {
	extended?: { urlId?: number };
}

interface FileLink {
	linkId: number;
	text: string;
	start: number;
	end: number;
}

/**
 * Links OSC 8 hyperlinks with a `file://` target. xterm's own provider skips
 * them, and allowing them there would also claim every other scheme.
 */
export class OscFileLinkProvider implements ILinkProvider {
	constructor(
		private readonly _terminal: Terminal,
		private readonly _resolver: TerminalLinkResolver,
		private readonly _onActivate: (
			event: MouseEvent,
			link: DetectedLink,
		) => void,
		private readonly _onHover?: (event: MouseEvent, link: DetectedLink) => void,
		private readonly _onLeave?: () => void,
	) {}

	provideLinks(
		bufferLineNumber: number,
		callback: (links: ILink[] | undefined) => void,
	): void {
		this._provideLinks(bufferLineNumber).then(
			(links) => callback(links.length > 0 ? links : undefined),
			() => callback(undefined),
		);
	}

	private async _provideLinks(bufferLineNumber: number): Promise<ILink[]> {
		const links = await Promise.all(
			this._fileLinksOnLine(bufferLineNumber - 1).map(
				async ({ uri, text, range }) => {
					const target = splitFileLocation(uri);
					const resolved = await this._resolver.resolveLink(target.path);
					if (!resolved) return null;

					const { row, col } =
						target.row === undefined ? splitFileLocation(text) : target;
					const link: DetectedLink = {
						text,
						startIndex: 0,
						endIndex: text.length,
						resolvedPath: resolved.path,
						isDirectory: resolved.isDirectory,
						row,
						col,
						rowEnd: undefined,
						colEnd: undefined,
					};
					return {
						range,
						text,
						activate: (event: MouseEvent) => this._onActivate(event, link),
						hover: (event: MouseEvent) => this._onHover?.(event, link),
						leave: () => this._onLeave?.(),
					};
				},
			),
		);
		return links.filter((link) => link !== null);
	}

	private _fileLinksOnLine(lineIndex: number) {
		const oscLinks = (this._terminal as TerminalInternals)._core
			?._oscLinkService;
		if (!oscLinks) return [];

		const { cols } = this._terminal;
		const buffer = this._terminal.buffer.active;
		const cellAt = (x: number, y: number) =>
			buffer.getLine(y)?.getCell(x) as
				| (IBufferCell & CellInternals)
				| undefined;
		const linkIdAt = (x: number, y: number) => cellAt(x, y)?.extended?.urlId;
		const linkWrapsInto = (y: number) =>
			buffer.getLine(y)?.isWrapped &&
			!!linkIdAt(0, y) &&
			linkIdAt(0, y) === linkIdAt(cols - 1, y - 1);

		let firstLine = lineIndex;
		while (linkWrapsInto(firstLine)) firstLine--;
		let lastLine = lineIndex;
		while (linkWrapsInto(lastLine + 1)) lastLine++;

		const links: FileLink[] = [];
		for (let i = firstLine * cols; i < (lastLine + 1) * cols; i++) {
			const cell = cellAt(i % cols, Math.floor(i / cols));
			const linkId = cell?.extended?.urlId;
			if (!cell || !linkId) continue;
			const chars = cell.getChars();
			const last = links.at(-1);
			if (last?.linkId === linkId && last.end === i - 1) {
				last.text += chars;
				last.end = i;
			} else links.push({ linkId, text: chars, start: i, end: i });
		}

		const position = (i: number) => ({
			x: (i % cols) + 1,
			y: Math.floor(i / cols) + 1,
		});
		return links.flatMap(({ linkId, text, start, end }) => {
			const uri = oscLinks.getLinkData(linkId)?.uri;
			const range = { start: position(start), end: position(end) };
			const isOnLine =
				range.start.y <= lineIndex + 1 && range.end.y >= lineIndex + 1;
			return isOnLine && uri?.startsWith("file://")
				? [{ uri, text, range }]
				: [];
		});
	}
}
