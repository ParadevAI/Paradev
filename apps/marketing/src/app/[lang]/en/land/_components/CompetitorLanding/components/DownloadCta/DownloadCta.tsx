"use client";

import { useState } from "react";
import { DownloadButton } from "@/app/[lang]/components/DownloadButton";
import { WaitlistModal } from "@/app/[lang]/components/WaitlistModal";
import type { DownloadSource } from "@/lib/analytics";

export function DownloadCta({ source }: { source: DownloadSource }) {
	const [isWaitlistOpen, setIsWaitlistOpen] = useState(false);

	return (
		<>
			<DownloadButton
				source={source}
				onJoinWaitlist={() => setIsWaitlistOpen(true)}
			/>
			<WaitlistModal
				isOpen={isWaitlistOpen}
				onClose={() => setIsWaitlistOpen(false)}
			/>
		</>
	);
}
