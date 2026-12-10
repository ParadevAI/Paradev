import { Plural, Trans } from "@lingui/react/macro";
import { formatDate as formatLocaleDate } from "@superset/i18n/format";
import { useFormat } from "@superset/i18n/react";
import { HiArrowTopRightOnSquare } from "react-icons/hi2";
import { cn } from "../../lib/utils";
import { Section } from "../Section";
import { Badge } from "../ui/badge";
import type { InvoiceSummary } from "./types";

function formatDate(timestamp: number) {
	return formatLocaleDate(new Date(timestamp * 1000));
}

interface RecentInvoicesProps {
	invoices: InvoiceSummary[] | undefined;
	onOpen: (url: string) => void;
	showEmpty?: boolean;
}

export function RecentInvoices({
	invoices,
	onOpen,
	showEmpty = false,
}: RecentInvoicesProps) {
	const { formatPrice } = useFormat();

	if (!invoices || (invoices.length === 0 && !showEmpty)) {
		return null;
	}

	return (
		<Section title={<Trans>Recent invoices</Trans>}>
			{invoices.length === 0 ? (
				<p className="text-sm text-muted-foreground">
					<Trans>No invoices yet.</Trans>
				</p>
			) : (
				<div className="divide-y divide-border">
					{invoices.map((invoice) => (
						<div
							key={invoice.id}
							className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0 sm:gap-8"
						>
							<div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm sm:gap-x-6">
								<span className="whitespace-nowrap text-muted-foreground tabular-nums">
									{formatDate(invoice.date)}
								</span>
								{invoice.purchase && (
									<span className="min-w-0 truncate">
										{invoice.purchase.kind === "credits" ? (
											<Trans>Credit purchase</Trans>
										) : (
											<Trans>
												{invoice.purchase.planName} plan,{" "}
												<Plural
													value={invoice.purchase.seats}
													one="# seat"
													other="# seats"
												/>
											</Trans>
										)}
									</span>
								)}
								<span
									className={cn(
										"tabular-nums",
										invoice.isUnpaid && "font-medium",
									)}
								>
									{formatPrice(
										invoice.isUnpaid ? invoice.amountDue : invoice.amountPaid,
										invoice.currency,
									)}
								</span>
								{invoice.isUnpaid && (
									<Badge
										variant="outline"
										className="border-warning/30 bg-warning/10 text-warning"
									>
										{invoice.status === "uncollectible" ? (
											<Trans>Uncollectible</Trans>
										) : (
											<Trans>Unpaid</Trans>
										)}
									</Badge>
								)}
							</div>
							{invoice.hostedInvoiceUrl ? (
								<button
									type="button"
									onClick={() => onOpen(invoice.hostedInvoiceUrl as string)}
									className={cn(
										"flex shrink-0 items-center gap-1 whitespace-nowrap text-xs",
										invoice.isUnpaid
											? "text-warning hover:text-warning/80"
											: "text-muted-foreground hover:text-foreground",
									)}
								>
									{invoice.isUnpaid ? (
										<Trans>Pay now</Trans>
									) : (
										<Trans>View</Trans>
									)}
									<HiArrowTopRightOnSquare className="h-3 w-3" />
								</button>
							) : null}
						</div>
					))}
				</div>
			)}
		</Section>
	);
}
