import { errorMessage } from "@superset/i18n/errors";
import type { CreditQuote } from "@superset/shared/cloud-usage-api";
import { useEffect, useRef, useState } from "react";
import { toast } from "../../../../../ui/sonner";

type QuoteResult = { text: string; quote: CreditQuote };

/**
 * The server's quote for typed dollars: null for text that is not an amount, undefined while it loads or when the request fails.
 * `settle(usd)` gives the text for a quoted amount and keeps the current quote for it, because a quoted amount is whole pack units and quotes the same.
 */
export function useCreditQuote(
	text: string,
	quote: (usd: number) => Promise<CreditQuote>,
): [CreditQuote | undefined, (usd: number) => string] {
	const quoteRef = useRef(quote);
	quoteRef.current = quote;
	const [result, setResult] = useState<QuoteResult | null>(null);
	const resultRef = useRef(result);
	resultRef.current = result;

	useEffect(() => {
		if (resultRef.current?.text === text) return;
		const usd = Number(text);
		if (text.trim() === "" || !Number.isFinite(usd) || usd < 0) {
			setResult({ text, quote: null });
			return;
		}
		let current = true;
		quoteRef.current(usd).then(
			(value) => current && setResult({ text, quote: value }),
			(error) => current && toast.error(errorMessage(error)),
		);
		return () => {
			current = false;
		};
	}, [text]);

	const value = result?.text === text ? result.quote : undefined;
	const settle = (usd: number) => {
		const settled = usd.toFixed(2);
		if (value !== undefined) setResult({ text: settled, quote: value });
		return settled;
	};
	return [value, settle];
}
