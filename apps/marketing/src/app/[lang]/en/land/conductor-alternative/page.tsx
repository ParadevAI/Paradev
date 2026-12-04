import { initServerI18n } from "@/app/i18n-server";
import { AdLanding } from "../_components/AdLanding";
import { adLandingCopy } from "../ad-copy";
import { landingCopyMetadata } from "../metadata";

const slug = "conductor-alternative";
const copy = adLandingCopy[slug];
export const metadata = landingCopyMetadata(slug, copy);
export default async function Page() {
	await initServerI18n();
	return <AdLanding copy={copy} />;
}
