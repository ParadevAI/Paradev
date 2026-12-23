export function checkoutUrls({
	webUrl,
	protocol,
	organizationId,
	planId,
}: {
	webUrl: string;
	protocol: string;
	organizationId: string;
	planId: string;
}): { successUrl: string; cancelUrl: string } {
	const success = new URL("/settings/billing", webUrl);
	success.searchParams.set("success", "true");
	success.searchParams.set("desktop_protocol", protocol);
	success.searchParams.set("desktop_organization", organizationId);
	success.searchParams.set("desktop_plan", planId);

	const cancel = new URL("/settings/billing", webUrl);
	cancel.searchParams.set("canceled", "true");
	cancel.searchParams.set("desktop_protocol", protocol);

	return { successUrl: success.toString(), cancelUrl: cancel.toString() };
}
