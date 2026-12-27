import { Fragment, type ReactNode } from "react";

const SEPARATOR = /([/?&=_.#~:])/;

export function breakAtSeparators(text: string): ReactNode[] {
	return text.split(SEPARATOR).map((part, index) =>
		SEPARATOR.test(part) ? (
			// biome-ignore lint/suspicious/noArrayIndexKey: parts of one fixed string
			<Fragment key={index}>
				{part}
				<wbr />
			</Fragment>
		) : (
			part
		),
	);
}
