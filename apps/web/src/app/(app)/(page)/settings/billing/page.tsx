import { msg } from "@lingui/core/macro";
import { Button } from "@superset/ui/button";
import Link from "next/link";
import { redirect } from "next/navigation";
import { HiCheckCircle } from "react-icons/hi2";
import {
	desktopCheckoutCancelUrl,
	desktopCheckoutReturnUrl,
} from "@/lib/desktop-protocol";
import { initServerI18n } from "@/lib/i18n-server";
import { cloudUsageEnabled } from "../../../utils/cloudUsageEnabled";
import { BillingSettings } from "./components/BillingSettings";
import { ReturnToDesktop } from "./components/ReturnToDesktop";

export default async function BillingPage({
	searchParams,
}: {
	searchParams: Promise<{
		success?: string;
		canceled?: string;
		organization?: string;
		plan?: string;
		interval?: string;
		desktop_protocol?: string;
		desktop_organization?: string;
		desktop_plan?: string;
	}>;
}) {
	const {
		success,
		canceled,
		organization,
		plan,
		interval,
		desktop_protocol: desktopProtocol,
		desktop_organization: desktopOrganization,
		desktop_plan: desktopPlan,
	} = await searchParams;

	if (plan) {
		const query = new URLSearchParams(
			Object.entries({ organization, plan, interval }).filter(
				(entry): entry is [string, string] => entry[1] !== undefined,
			),
		);
		redirect(`/settings/billing/plans?${query}`);
	}

	if (success === "true") {
		const i18n = await initServerI18n();
		const desktopUrl = desktopCheckoutReturnUrl({
			protocol: desktopProtocol,
			organizationId: desktopOrganization,
			planId: desktopPlan,
		});
		return (
			<div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
				<HiCheckCircle className="h-12 w-12 text-green-500" />
				<h1 className="text-2xl font-semibold">
					{i18n._(msg({ message: "Payment Successful" }))}
				</h1>
				<p className="text-muted-foreground">
					{i18n._(
						msg({
							message:
								"Your subscription is active. Your new plan's features are ready to use.",
						}),
					)}
				</p>
				{desktopUrl ? (
					<ReturnToDesktop url={desktopUrl} />
				) : (
					<Button variant="outline" className="mt-3" asChild>
						<Link href="/settings/billing">
							{i18n._(msg({ message: "Back to billing" }))}
						</Link>
					</Button>
				)}
			</div>
		);
	}

	const desktopCancelUrl =
		canceled === "true" ? desktopCheckoutCancelUrl(desktopProtocol) : null;
	if (desktopCancelUrl) {
		return (
			<div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
				<ReturnToDesktop url={desktopCancelUrl} />
			</div>
		);
	}

	return (
		<BillingSettings
			organizationId={organization}
			cloudUsageEnabled={await cloudUsageEnabled()}
		/>
	);
}
