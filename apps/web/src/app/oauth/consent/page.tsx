import { msg } from "@lingui/core/macro";
import { auth } from "@superset/auth/server";
import { db } from "@superset/db/client";
import { headers } from "next/headers";
import Image from "next/image";
import { env } from "@/env";
import { initServerI18n } from "@/lib/i18n-server";
import { api } from "@/trpc/server";
import { ConsentForm } from "./components/ConsentForm";
import { getRedirectTarget } from "./utils/getRedirectTarget";
import { loadConsent } from "./utils/loadConsent";

interface ConsentPageProps {
	searchParams: Promise<{
		client_id?: string;
		redirect_uri?: string;
		scope?: string;
		resource?: string | string[];
	}>;
}

export default async function ConsentPage({ searchParams }: ConsentPageProps) {
	const i18n = await initServerI18n();

	const [requestHeaders, params] = await Promise.all([headers(), searchParams]);
	const client_id = params.client_id;
	const scope = params.scope;
	const resources = [params.resource ?? []].flat();
	const getSession = () => auth.api.getSession({ headers: requestHeaders });

	if (!client_id) {
		if (!(await getSession())) return null;
		return (
			<div className="relative flex min-h-screen flex-col">
				<header className="container mx-auto px-6 py-6">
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
				<main className="flex flex-1 items-center justify-center">
					<div className="mx-auto flex w-full flex-col justify-center space-y-6 sm:w-[400px]">
						<div className="flex flex-col space-y-2 text-center">
							<h1 className="text-2xl font-semibold tracking-tight text-red-600">
								{i18n._(
									msg({
										message: "Invalid Request",
									}),
								)}
							</h1>
							<p className="text-muted-foreground text-sm">
								{i18n._(
									msg({
										message: "Missing required authorization parameters.",
									}),
								)}
							</p>
						</div>
					</div>
				</main>
			</div>
		);
	}

	const scopes = scope?.split(" ").filter(Boolean) ?? ["openid"];

	const trpc = await api();
	const loaded = await loadConsent({
		getSession,
		listOrganizations: () => trpc.user.myOrganizations.query(),
		findClient: () =>
			db.query.oauthClients.findFirst({
				where: (table, { eq }) => eq(table.clientId, client_id),
				columns: { name: true, redirectUris: true },
			}),
	});
	// Defensive — middleware should have caught this.
	if (!loaded) return null;
	const {
		session,
		organizations: userOrganizations,
		client: oauthApp,
	} = loaded;
	const redirect = getRedirectTarget(
		params.redirect_uri,
		oauthApp?.redirectUris ?? [],
	);

	const extendedSession = session.session as typeof session.session & {
		activeOrganizationId?: string | null;
	};
	const defaultOrgId =
		extendedSession.activeOrganizationId ?? userOrganizations[0]?.id;

	return (
		<div className="relative flex min-h-screen flex-col">
			<header className="container mx-auto px-6 py-6">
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
			<main className="flex flex-1 items-center justify-center">
				<ConsentForm
					clientId={client_id}
					clientName={oauthApp?.name ?? undefined}
					redirect={redirect ?? undefined}
					resources={[...new Set(resources)]}
					scopes={scopes}
					userName={session.user.name}
					organizations={userOrganizations.map((org) => ({
						id: org.id,
						name: org.name,
					}))}
					defaultOrganizationId={defaultOrgId}
				/>
			</main>
		</div>
	);
}
