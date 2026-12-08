import { Fragment } from "react";

const PATH_BREAK = /(?<=[^\s/\\][/\\])(?![/\\])/;
const URL_BREAK = /(?<=[^\s/\\?&=][/\\?&=])(?![/\\?&=])/;
const MAX_BREAKS = 200;

/** Lets a long path wrap after `/` or `\`, and a URL also after `?&=`, before `break-words` splits a word. */
export function BreakAtSeparators({ text }: { text: string }) {
	const parts = text.split(text.includes("://") ? URL_BREAK : PATH_BREAK);
	if (parts.length > MAX_BREAKS) return text;
	let offset = 0;
	return parts.map((part, index) => {
		const key = offset;
		offset += part.length;
		return (
			<Fragment key={key}>
				{index > 0 && <wbr />}
				{part}
			</Fragment>
		);
	});
}
