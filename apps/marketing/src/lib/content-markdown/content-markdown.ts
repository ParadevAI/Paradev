import { COMPANY } from "@superset/shared/constants";
import {
	type MdxComponentRenderer,
	mdxToMarkdown,
} from "@superset/shared/mdx-to-markdown";

const absolute = (href: string) =>
	href.startsWith("/") ? `${COMPANY.MARKETING_URL}${href}` : href;

const COMPONENTS: Record<string, MdxComponentRenderer> = {
	PRBadge: ({ attributes: { url } }) => {
		if (!url) return "";
		const number = /\/pull\/(\d+)/.exec(url)?.[1];
		return `([${number ? `#${number}` : "PR"}](${url}))`;
	},
	Video: ({ attributes: { src, title } }) =>
		src ? `[Video${title ? `: ${title}` : ""}](${absolute(src)})` : "",
	Testimonial: ({ attributes: { name, role, href }, children }) => {
		const author = href && name ? `[${name}](${absolute(href)})` : name;
		return [
			...children.split("\n"),
			...(author ? ["", [author, role].filter(Boolean).join(", ")] : []),
		]
			.map((line) => (line ? `> ${line}` : ">"))
			.join("\n");
	},
};

export function contentMarkdown(mdx: string): string {
	return mdxToMarkdown(mdx, {
		baseUrl: COMPANY.MARKETING_URL,
		components: COMPONENTS,
	});
}
