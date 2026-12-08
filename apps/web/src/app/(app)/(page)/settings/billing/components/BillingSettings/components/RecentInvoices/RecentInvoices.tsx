"use client";

import { RecentInvoices as RecentInvoicesList } from "@superset/ui/recent-invoices";
import { useQuery } from "@tanstack/react-query";
import { useTRPC } from "@/trpc/react";

export function RecentInvoices() {
	const trpc = useTRPC();
	const { data: invoices } = useQuery(trpc.billing.invoices.queryOptions());

	if (!invoices?.length) return null;

	return (
		<RecentInvoicesList
			invoices={invoices}
			onOpen={(url) => window.open(url, "_blank", "noopener,noreferrer")}
		/>
	);
}
