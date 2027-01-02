import { useLingui } from "@lingui/react/macro";
import { QUOTES, type QuoteId } from "./constants";

interface TestimonialQuoteProps {
	quote: QuoteId;
	large?: boolean;
}

export function TestimonialQuote({ quote, large }: TestimonialQuoteProps) {
	const { t } = useLingui();
	const { text, author, role, url } = QUOTES[quote];
	const isPost = typeof text === "string";

	return (
		<figure>
			<blockquote
				lang={isPost ? "en" : undefined}
				className={`whitespace-pre-line text-pretty text-foreground ${large ? "font-light text-xl leading-snug tracking-[-0.02em] sm:text-3xl" : "text-base leading-relaxed"}`}
			>
				“{isPost ? text : t(text)}”
			</blockquote>
			<figcaption className={`text-sm ${large ? "mt-6" : "mt-3"}`}>
				<a
					href={url}
					target="_blank"
					rel="noopener noreferrer"
					className="text-foreground underline decoration-border underline-offset-4 transition-colors hover:decoration-foreground"
				>
					{author}
				</a>
				{role && (
					<span className="mt-0.5 block text-muted-foreground">{t(role)}</span>
				)}
			</figcaption>
		</figure>
	);
}
