"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import { COMPANY } from "@superset/shared/constants";
import { ArrowUpRight, Check, Smartphone } from "lucide-react";
import Image from "next/image";
import { useEffect, useState } from "react";
import { FaApple, FaGooglePlay } from "react-icons/fa";
import { type MobileStore, mobileStoreFor } from "../../utils/mobileStoreFor";
import { DownloadButton } from "../DownloadButton";
import { TrackedLink } from "../TrackedLink";
import { WaitlistModal } from "../WaitlistModal";
import styles from "./HeroSection.module.css";
import { JOBS } from "./jobs";

const mobileLinks = {
	app_store: { href: COMPANY.APP_STORE_URL, Icon: FaApple },
	google_play: { href: COMPANY.PLAY_STORE_URL, Icon: FaGooglePlay },
	mobile: { href: "/mobile", Icon: Smartphone },
};

export function HeroSection() {
	const { t } = useLingui();
	const [job, setJob] = useState<(typeof JOBS)[number]>(JOBS[0]);
	const [isWaitlistOpen, setIsWaitlistOpen] = useState(false);
	const [deviceStore, setDeviceStore] = useState<MobileStore | null>(null);
	const { href: mobileUrl, Icon: StoreIcon } =
		mobileLinks[deviceStore ?? "mobile"];

	useEffect(() => {
		setDeviceStore(
			mobileStoreFor(navigator.userAgent, navigator.maxTouchPoints),
		);
	}, []);

	return (
		<section
			id="how-it-works"
			className={styles.chooser}
			aria-labelledby="job-question"
		>
			<h1 id="job-question">
				<Trans>What do you want to do?</Trans>
			</h1>
			<p id="hero-subheadline" className={styles.intro}>
				<Trans>
					Paradev is an open-source workspace for Claude Code, Codex, and other
					coding agents.
				</Trans>
			</p>
			<fieldset aria-labelledby="job-question" className={styles.choices}>
				{JOBS.map((choice) => (
					<label key={choice.id} className={styles.choice}>
						<input
							type="radio"
							className="sr-only"
							name="job"
							checked={job.id === choice.id}
							value={choice.id}
							onChange={() => setJob(choice)}
							aria-controls="job-path"
						/>
						<Image
							src={`/images/jobs/${choice.id}.png`}
							alt=""
							width={144}
							height={72}
							unoptimized
							loading="eager"
						/>
						<span className={styles.label}>
							<span className={styles.marker}>
								<Check aria-hidden="true" strokeWidth={3.5} />
							</span>
							{t(choice.label)}
						</span>
					</label>
				))}
			</fieldset>

			<div id="job-path" className={styles.path}>
				<div className={styles.copy}>
					<div aria-live="polite" aria-atomic="true">
						<span className={styles.feature}>
							<job.Icon size={16} aria-hidden="true" />
							{t(job.feature)}
						</span>
						<h2>{t(job.title)}</h2>
						<p>{t(job.description)}</p>
					</div>
					<div className={styles.actions}>
						{deviceStore || job.id === "mobile" ? (
							<TrackedLink
								href={mobileUrl}
								event={
									deviceStore ? "mobile_store_clicked" : "mobile_page_clicked"
								}
								properties={{ source: "hero", store: deviceStore }}
								className={styles.download}
							>
								<StoreIcon size={17} aria-hidden="true" />
								<Trans>Get the mobile app</Trans>
							</TrackedLink>
						) : (
							<DownloadButton
								source="hero"
								className={styles.download}
								onJoinWaitlist={() => setIsWaitlistOpen(true)}
							/>
						)}
						<a
							className={styles.guide}
							href={`${COMPANY.DOCS_URL}${job.guide}`}
						>
							<Trans>Read the guide</Trans>
							<ArrowUpRight aria-hidden="true" size={16} />
						</a>
					</div>
				</div>
				<div className={styles.view}>
					<Image
						src={`/images/jobs/${job.id}-landscape.png`}
						alt=""
						unoptimized
						fill
						className={styles.landscape}
					/>
					<div className={styles.capture}>
						<Image
							key={job.id}
							src={job.image}
							alt={t(job.alt)}
							fill
							unoptimized
							loading="eager"
							className="object-contain"
						/>
					</div>
				</div>
			</div>
			<WaitlistModal
				isOpen={isWaitlistOpen}
				onClose={() => setIsWaitlistOpen(false)}
			/>
		</section>
	);
}
