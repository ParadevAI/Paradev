import { useEffect, useRef, useState } from "react";

export interface Quote {
	purchaseUsd: number | null;
	thresholdUsd: number | null;
}

/** The server's quote for typed dollars: undefined while it loads, null for text that is not an amount or a failed quote. */
export function useCreditQuote(
	text: string,
	quote: (usd: number) => Promise<Quote | null>,
): Quote | null | undefined {
	const quoteRef = useRef(quote);
	quoteRef.current = quote;
	const [result, setResult] = useState<{
		text: string;
		quote: Quote | null;
	} | null>(null);

	useEffect(() => {
		const usd = Number(text);
		if (text.trim() === "" || !Number.isFinite(usd) || usd < 0) {
			setResult({ text, quote: null });
			return;
		}
		let current = true;
		quoteRef.current(usd).then(
			(value) => current && setResult({ text, quote: value }),
			() => current && setResult({ text, quote: null }),
		);
		return () => {
			current = false;
		};
	}, [text]);

	return result?.text === text ? result.quote : undefined;
}
