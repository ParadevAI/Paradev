import type { AnchorHTMLAttributes, MouseEvent, Ref } from "react";
import { action } from "storybook/actions";

type NextLinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
	href: string | { pathname?: string; query?: Record<string, string> };
	prefetch?: boolean;
	replace?: boolean;
	scroll?: boolean;
	ref?: Ref<HTMLAnchorElement>;
};

const navigate = action("next/link");

function hrefToString(href: NextLinkProps["href"]): string {
	if (typeof href === "string") return href;
	const query = href.query ? `?${new URLSearchParams(href.query)}` : "";
	return `${href.pathname ?? ""}${query}`;
}

export default function Link({
	href,
	prefetch: _prefetch,
	replace: _replace,
	scroll: _scroll,
	onClick,
	...props
}: NextLinkProps) {
	const target = hrefToString(href);
	return (
		<a
			{...props}
			href={target}
			onClick={(event: MouseEvent<HTMLAnchorElement>) => {
				onClick?.(event);
				event.preventDefault();
				navigate(target);
			}}
		/>
	);
}
