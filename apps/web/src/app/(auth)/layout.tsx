import { auth } from "@superset/auth/server";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Image from "next/image";
import { redirect } from "next/navigation";

import { env } from "@/env";
import { AuthFooter } from "./components/AuthFooter";

export const metadata: Metadata = {
	robots: { index: false, follow: true },
};

export default async function AuthLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	const session = await auth.api.getSession({
		headers: await headers(),
	});

	if (session) {
		redirect("/");
	}

	return (
		<div className="flex min-h-dvh flex-col gap-8 px-6 pt-8 sm:px-0 sm:pt-0">
			<div className="flex flex-1 flex-col justify-center gap-6 sm:gap-0">
				<header className="container mx-auto flex justify-center sm:justify-start sm:p-6">
					<a href={env.NEXT_PUBLIC_MARKETING_URL}>
						<Image
							src="/title.svg"
							alt="Paradev"
							width={140}
							height={24}
							priority
						/>
					</a>
				</header>
				<main className="flex items-center justify-center sm:flex-1">
					{children}
				</main>
			</div>
			<AuthFooter />
		</div>
	);
}
