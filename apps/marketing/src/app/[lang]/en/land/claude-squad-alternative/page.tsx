import { initServerI18n } from "@/app/i18n-server";
import { CompetitorLanding } from "../_components/CompetitorLanding";
import { competitorCopy } from "../competitor-copy";
import { landingCopyMetadata } from "../metadata";

const slug = "claude-squad-alternative";
const copy = competitorCopy[slug];
export const metadata = landingCopyMetadata(slug, copy);
export default async function Page() {
	await initServerI18n();
	return <CompetitorLanding copy={copy} />;
}
