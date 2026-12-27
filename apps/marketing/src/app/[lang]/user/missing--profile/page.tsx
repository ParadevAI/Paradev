import { notFound } from "next/navigation";
import { initServerI18n } from "@/app/i18n-server";

export default async function MissingProfilePage() {
	await initServerI18n();
	notFound();
}
