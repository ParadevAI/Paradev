import { RecentInvoices as RecentInvoicesList } from "@superset/ui/recent-invoices";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { electronTrpc } from "renderer/lib/electron-trpc";

export function RecentInvoices() {
	// cloudTrpc, not the imperative client: it sends this window's organization
	// header, so the list belongs to the organization on screen.
	const { data: invoices } = cloudTrpc.billing.invoices.useQuery(undefined);
	const openUrl = electronTrpc.external.openUrl.useMutation();

	if (!invoices?.length) return null;

	return (
		<div className="border-t pt-6">
			<RecentInvoicesList
				invoices={invoices}
				onOpen={(url) => openUrl.mutate(url)}
			/>
		</div>
	);
}
