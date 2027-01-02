import { ArrowRight, ArrowUpRight } from "lucide-react";
import type { ReactNode } from "react";
import { LocaleLink } from "../../../LocaleLink";

interface WindowLinkProps {
	href: string;
	children: ReactNode;
}

export function WindowLink({ href, children }: WindowLinkProps) {
	const external = href.startsWith("http");
	const Arrow = external ? ArrowUpRight : ArrowRight;
	return (
		<LocaleLink
			href={href}
			{...(external && { target: "_blank", rel: "noopener noreferrer" })}
			className="-mx-2 inline-flex items-center gap-1 px-2 py-1 text-muted-foreground outline-none transition-colors hover:bg-foreground hover:text-background focus-visible:bg-brand focus-visible:text-black"
		>
			{children}
			<Arrow aria-hidden="true" className="size-3" />
		</LocaleLink>
	);
}
