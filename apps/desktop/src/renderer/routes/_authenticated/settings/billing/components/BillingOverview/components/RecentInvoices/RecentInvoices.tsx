import { RecentInvoices as RecentInvoicesList } from "@superset/ui/recent-invoices";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { electronTrpc } from "renderer/lib/electron-trpc";

export function RecentInvoices({ showEmpty }: { showEmpty: boolean }) {
	// cloudTrpc, not the imperative client: it sends this window's organization
	// header, so the list belongs to the organization on screen.
	const { data: invoices } = cloudTrpc.billing.invoices.useQuery(undefined);
	const openUrl = electronTrpc.external.openUrl.useMutation();

	return (
		<RecentInvoicesList
			invoices={invoices}
			onOpen={(url) => openUrl.mutate(url)}
			showEmpty={showEmpty}
		/>
	);
}
