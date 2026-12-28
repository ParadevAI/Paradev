import { readSuspensionNotice } from "@superset/auth/account-access";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { env } from "@/env";
import { AccountSuspended } from "./components/AccountSuspended";

export const metadata: Metadata = {
	robots: { index: false, follow: false },
	referrer: "no-referrer",
};

export default async function SuspendedPage({
	searchParams,
}: {
	searchParams: Promise<{ notice?: string | string[] }>;
}) {
	const { notice } = await searchParams;
	if (typeof notice !== "string") redirect("/sign-in");
	const callbackURL = await readSuspensionNotice(
		notice,
		env.BETTER_AUTH_SECRET,
	);
	if (!callbackURL) redirect("/sign-in");
	return <AccountSuspended callbackURL={callbackURL} />;
}
