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
					<div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 divide-y divide-border text-sm @sm:grid-cols-[auto_minmax(0,1fr)_auto_auto] @[45rem]:gap-x-6">
						{invoices.map((invoice) => (
							<div
								key={invoice.id}
								className="col-span-full grid grid-cols-subgrid items-center gap-y-1 py-3 first:pt-0 last:pb-0"
							>
								<span
									className={cn(
										"col-start-1 whitespace-nowrap text-muted-foreground tabular-nums",
										invoice.purchase
											? "row-start-2 @sm:row-start-1"
											: "row-start-1",
									)}
								>
									{formatDate(invoice.date)}
								</span>
								{(invoice.purchase || invoice.isUnpaid) && (
									<span
										className={cn(
											"col-start-1 flex min-w-0 items-center gap-2 @sm:col-start-2 @sm:row-start-1",
											invoice.purchase ? "row-start-1" : "row-start-2",
										)}
									>
										{invoice.purchase && (
											<span className="min-w-0 truncate">
												{invoice.purchase.kind === "credits" && (
													<Trans>Credit purchase</Trans>
												)}
												{invoice.purchase.kind === "seats" && (
													<Trans>Seat change</Trans>
												)}
												{invoice.purchase.kind === "plan" && (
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
											<span className="sr-only shrink-0 @[45rem]:not-sr-only">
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
											</span>
										)}
									</span>
								)}
								<span
									className={cn(
										"col-start-2 row-start-1 justify-self-end whitespace-nowrap text-right tabular-nums @sm:col-start-3",
										invoice.isUnpaid && "font-medium",
									)}
								>
									{formatPrice(
										invoice.isUnpaid ? invoice.amountDue : invoice.amountPaid,
										invoice.currency,
									)}
								</span>
								{invoice.hostedInvoiceUrl ? (
									<button
										type="button"
										onClick={() => onOpen(invoice.hostedInvoiceUrl as string)}
										className={cn(
											"col-start-2 row-start-2 flex items-center gap-1 justify-self-end whitespace-nowrap text-xs @sm:col-start-4 @sm:row-start-1",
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
