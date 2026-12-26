import { Link, Section, Text } from "@react-email/components";
import { COMPANY } from "@superset/shared/constants";
import { Button, EmailLayout } from "../../components";

export type AutoTopupFailureReason =
	| "charge_failed"
	| "missing_payment_method"
	| "payment_method_not_supported"
	| "suspended_after_failures";

export const AUTO_TOPUP_FAILURE_TEXT: Record<AutoTopupFailureReason, string> = {
	charge_failed: "Your card was declined.",
	missing_payment_method: "There is no card on file.",
	payment_method_not_supported:
		"The payment method on file can't be charged automatically.",
	suspended_after_failures:
		"Automatic top-ups are paused after several declined charges.",
};

interface AutoTopupFailedEmailProps {
	recipientName?: string | null;
	organizationName: string;
	reason: AutoTopupFailureReason;
	amount?: string | null;
	billingUrl: string;
}

export function AutoTopupFailedEmail({
	recipientName = "there",
	organizationName = "Acme Inc",
	reason = "charge_failed",
	amount = "$60.00",
	billingUrl = "https://app.paradev.com/settings/billing",
}: AutoTopupFailedEmailProps) {
	return (
		<EmailLayout preview={`Credit top-up failed for ${organizationName}`}>
			<Text className="text-[15px] leading-6 text-foreground m-0 mb-4">
				Hi {recipientName ?? "there"},
			</Text>

			<Text className="text-[15px] leading-6 text-foreground m-0 mb-4">
				The automatic {amount && <strong>{amount} </strong>}top-up of cloud
				credits for <strong>{organizationName}</strong> didn't go through.{" "}
				{AUTO_TOPUP_FAILURE_TEXT[reason]}
			</Text>

			<Section className="bg-[#fef2f2] border border-solid border-[#fecaca] rounded-lg p-4 mb-6">
				<Text className="text-[14px] leading-5 text-[#991b1b] m-0">
					<strong>Action required:</strong> Cloud workspaces stop when the
					credit balance runs out.{" "}
					{reason === "missing_payment_method"
						? "Add a payment method or buy credits to keep them running."
						: "Update your payment method or buy credits to keep them running."}
				</Text>
			</Section>

			<Section className="mb-6">
				<Button href={billingUrl}>Open Billing settings</Button>
			</Section>

			<Text className="text-[13px] leading-5 text-muted m-0">
				Need help? Please{" "}
				<Link href={COMPANY.MAIL_TO} className="text-muted underline">
					email support
				</Link>
				.
			</Text>
		</EmailLayout>
	);
}

export default AutoTopupFailedEmail;
