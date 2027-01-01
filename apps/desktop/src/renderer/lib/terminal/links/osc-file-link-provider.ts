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

interface CellInternals extends IBufferCell {
	extended?: { urlId?: number };
}

interface FileLink {
	uri: string;
	text: string;
	start: number;
	end: number;
}

const LOOKUP_TIMEOUT_MS = 250;

/**
 * Links OSC 8 hyperlinks with a `file://` target. xterm's own provider skips
 * them, and allowing them there would also claim every other scheme.
 */
export class OscFileLinkProvider implements ILinkProvider {
	private readonly _pending = new Map<
		string,
		ReturnType<TerminalLinkResolver["resolveLink"]>
	>();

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

	private _resolve(path: string) {
		const pending = this._pending.get(path);
		if (pending) return pending;

		const deadline = Promise.withResolvers<null>();
		const timer = setTimeout(() => deadline.resolve(null), LOOKUP_TIMEOUT_MS);
		const request = Promise.race([
			this._resolver.resolveLink(path),
			deadline.promise,
		]).finally(() => {
			clearTimeout(timer);
			this._pending.delete(path);
		});
		this._pending.set(path, request);
		return request;
	}

	private async _provideLinks(bufferLineNumber: number): Promise<ILink[]> {
		const lineIndex = bufferLineNumber - 1;
		const { cols } = this._terminal;
		const files = this._fileLinksOnLine(lineIndex);
		if (!files.length) return [];

		const results = await Promise.all(
			files.map(async (file) => {
				const target = splitFileLocation(file.uri);
				const resolved = await this._resolve(target.path);
				return { file, target, resolved };
			}),
		);

		const current = this._fileLinksOnLine(lineIndex);
		const position = (i: number) => ({
			x: (i % cols) + 1,
			y: Math.floor(i / cols) + 1,
		});
		return results.flatMap(({ file, target, resolved }) => {
			const { uri, text, start, end } = file;
			const isCurrent = (links: FileLink[]) =>
				this._terminal.cols === cols &&
				links.some(
					(link) =>
						link.start === start &&
						link.end === end &&
						link.uri === uri &&
						link.text === text,
				);
			if (!resolved || !isCurrent(current)) return [];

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
			return [
				{
					range: { start: position(start), end: position(end) },
					// xterm compares text and range between mouse-down and mouse-up.
					text: JSON.stringify([uri, resolved.path, text]),
					activate: (event: MouseEvent) => {
						if (isCurrent(this._fileLinksOnLine(lineIndex)))
							this._onActivate(event, link);
					},
					hover: (event: MouseEvent) => this._onHover?.(event, link),
					leave: () => this._onLeave?.(),
				},
			];
		});
	}

	private _fileLinksOnLine(lineIndex: number) {
		const oscLinks = (this._terminal as TerminalInternals)._core
			?._oscLinkService;
		if (!oscLinks) return [];

		const { cols } = this._terminal;
		const buffer = this._terminal.buffer.active;
		const cell = buffer.getNullCell();
		const cellAt = (i: number): CellInternals | undefined =>
			buffer.getLine(Math.floor(i / cols))?.getCell(i % cols, cell);
		const linkIdAt = (i: number) => cellAt(i)?.extended?.urlId;
		const isContinuous = (i: number) =>
			i % cols !== 0 ||
			(i / cols < buffer.length && buffer.getLine(i / cols)?.isWrapped);

		const links: FileLink[] = [];
		const lineEnd = (lineIndex + 1) * cols;
		for (let i = lineIndex * cols; i < lineEnd; i++) {
			const linkId = linkIdAt(i);
			if (!linkId) continue;
			const uri = oscLinks.getLinkData(linkId)?.uri;
			if (!uri || !/^file:\/\/(?:localhost)?\//i.test(uri)) {
				while (i + 1 < lineEnd && linkIdAt(i + 1) === linkId) i++;
				continue;
			}

			let start = i;
			while (start > 0 && isContinuous(start) && linkIdAt(start - 1) === linkId)
				start--;
			let text = "";
			let end = start;
			while (true) {
				const current = cellAt(end);
				if (current?.extended?.urlId !== linkId) break;
				text += current.getChars();
				end++;
				if (!isContinuous(end)) break;
			}
			links.push({ uri, text, start, end: end - 1 });
			i = end - 1;
		}
		return links;
	}
}
