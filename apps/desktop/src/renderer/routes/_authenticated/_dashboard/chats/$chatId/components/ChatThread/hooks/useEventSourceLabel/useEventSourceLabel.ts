import { useLingui } from "@lingui/react/macro";
import { INTEGRATIONS } from "@superset/shared/integrations";
import { useCallback } from "react";

/** The name people know an event's source by: the product's own name, or what started it. */
export function useEventSourceLabel() {
	const { t } = useLingui();
	return useCallback(
		(source: string) => {
			const product = INTEGRATIONS.find(
				(integration) => integration.provider === source,
			);
			if (product) return product.label;
			if (source === "schedule") return t({ message: "Schedule" });
			if (source === "webhook") return t({ message: "Webhook" });
			return source.charAt(0).toUpperCase() + source.slice(1);
		},
		[t],
	);
}
