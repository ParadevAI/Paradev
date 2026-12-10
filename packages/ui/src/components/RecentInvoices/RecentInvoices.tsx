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
				<div className="@container">
					<div className="grid grid-cols-[auto_auto_minmax(0,1fr)_auto] gap-x-4 divide-y divide-border text-sm @xl:grid-cols-[auto_minmax(0,max-content)_auto_auto_minmax(0,1fr)] @xl:gap-x-6">
						{invoices.map((invoice) => (
							<div
								key={invoice.id}
								className="col-span-full grid grid-cols-subgrid items-center gap-y-1 py-3 first:pt-0 last:pb-0"
							>
								<span className="col-start-1 row-start-1 whitespace-nowrap text-muted-foreground tabular-nums">
									{formatDate(invoice.date)}
								</span>
								<span
									className={cn(
										"col-start-2 row-start-1 whitespace-nowrap text-right tabular-nums @xl:col-start-3",
										invoice.isUnpaid && "font-medium",
									)}
								>
									{formatPrice(
										invoice.isUnpaid ? invoice.amountDue : invoice.amountPaid,
										invoice.currency,
									)}
								</span>
								{(invoice.purchase || invoice.isUnpaid) && (
									<div className="col-span-full row-start-2 flex min-w-0 items-center gap-2 @xl:contents">
										{invoice.purchase && (
											<span className="min-w-0 truncate @xl:col-start-2 @xl:row-start-1">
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
										{invoice.isUnpaid && (
											<Badge
												variant="outline"
												className="justify-self-start border-warning/30 bg-warning/10 text-warning @xl:col-start-4 @xl:row-start-1"
											>
												{invoice.status === "uncollectible" ? (
													<Trans>Uncollectible</Trans>
												) : (
													<Trans>Unpaid</Trans>
												)}
											</Badge>
										)}
									</div>
								)}
								{invoice.hostedInvoiceUrl ? (
									<button
										type="button"
										onClick={() => onOpen(invoice.hostedInvoiceUrl as string)}
										className={cn(
											"col-start-4 row-start-1 flex items-center gap-1 justify-self-end whitespace-nowrap text-xs @xl:col-start-5",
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
				</div>
			)}
		</Section>
	);
}
