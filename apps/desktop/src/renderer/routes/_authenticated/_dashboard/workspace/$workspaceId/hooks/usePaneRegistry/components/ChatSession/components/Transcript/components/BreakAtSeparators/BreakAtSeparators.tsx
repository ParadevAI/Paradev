import { Fragment } from "react";

const PATH_BREAK = /(?<=[^\s/\\][/\\])(?![/\\])/;
const URL_BREAK = /(?<=[^\s/\\?&=][/\\?&=])(?![/\\?&=])/;
const SEPARATOR_WITH_TAIL = /\S{1,4}$/;
const MAX_BREAKS = 200;

/**
 * Lets a long path wrap after `/` or `\`, and a URL also after `?&=`, before
 * `break-words` splits a word. Each separator stays on one line with the last
 * characters before it, so it never starts a line alone.
 */
export function BreakAtSeparators({ text }: { text: string }) {
	const parts = text.split(text.includes("://") ? URL_BREAK : PATH_BREAK);
	if (parts.length > MAX_BREAKS) return text;
	let offset = 0;
	return parts.map((part, index) => {
		const key = offset;
		offset += part.length;
		const tail =
			index < parts.length - 1 ? part.match(SEPARATOR_WITH_TAIL)?.[0] : "";
		if (!tail) {
			return (
				<Fragment key={key}>
					{index > 0 && <wbr />}
					{part}
				</Fragment>
			);
		}
		return (
			<Fragment key={key}>
				{index > 0 && <wbr />}
				{part.slice(0, -tail.length)}
				<span className="whitespace-nowrap">{tail}</span>
			</Fragment>
		);
	});
}
