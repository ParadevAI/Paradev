import { errorMessage } from "@superset/i18n/errors";
import type { CreditQuote } from "@superset/shared/cloud-usage-api";
import { useEffect, useRef, useState } from "react";
import { toast } from "../../../../../ui/sonner";

/** The server's quote for typed dollars: null for text that is not an amount, undefined while it loads or when the request fails. */
export function useCreditQuote(
	text: string,
	quote: (usd: number) => Promise<CreditQuote>,
): CreditQuote | undefined {
	const quoteRef = useRef(quote);
	quoteRef.current = quote;
	const [result, setResult] = useState<{
		text: string;
		quote: CreditQuote;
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
			(error) => current && toast.error(errorMessage(error)),
		);
		return () => {
			current = false;
		};
	}, [text]);

	return result?.text === text ? result.quote : undefined;
}
