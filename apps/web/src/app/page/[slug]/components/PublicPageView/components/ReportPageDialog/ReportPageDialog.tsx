"use client";

import { useLingui as useTranslation } from "@lingui/react";
import { Trans, useLingui } from "@lingui/react/macro";
import type { PageReportReason } from "@superset/db/enums";
import { errorMessage } from "@superset/i18n/errors";
import { Button } from "@superset/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@superset/ui/dialog";
import { Input } from "@superset/ui/input";
import { Label } from "@superset/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@superset/ui/select";
import { Textarea } from "@superset/ui/textarea";
import { useMutation } from "@tanstack/react-query";
import { Flag } from "lucide-react";
import { useRef, useState } from "react";
import { useTRPC } from "@/trpc/react";
import { REPORT_REASONS } from "./constants";

interface ReportPageDialogProps {
	slug: string;
	signedIn: boolean;
}

export function ReportPageDialog({ slug, signedIn }: ReportPageDialogProps) {
	const { t } = useLingui();
	const { _: translate } = useTranslation();
	const trpc = useTRPC();
	const [open, setOpen] = useState(false);
	const [reason, setReason] = useState<PageReportReason | "">("");
	const [details, setDetails] = useState("");
	const [email, setEmail] = useState("");
	const [reasonMissing, setReasonMissing] = useState(false);
	const [heldHeight, setHeldHeight] = useState<number | null>(null);
	const contentRef = useRef<HTMLDivElement>(null);
	const reasonRef = useRef<HTMLButtonElement>(null);

	const report = useMutation(trpc.page.report.mutationOptions());

	const reset = () => {
		setReason("");
		setDetails("");
		setEmail("");
		setReasonMissing(false);
		setHeldHeight(null);
		report.reset();
	};

	const close = () => {
		setOpen(false);
		reset();
	};

	const submit = () => {
		if (!reason) {
			setReasonMissing(true);
			reasonRef.current?.focus();
			return;
		}
		report.mutate(
			{
				slug,
				reason,
				details: details.trim() || undefined,
				reporterEmail: !signedIn && email.trim() ? email.trim() : undefined,
			},
			{
				onSuccess: () =>
					setHeldHeight(contentRef.current?.offsetHeight ?? null),
			},
		);
	};

	return (
		<Dialog
			modal
			open={open}
			onOpenChange={(next) => {
				setOpen(next);
				if (!next) reset();
			}}
		>
			<DialogTrigger asChild>
				<Button size="xs" variant="ghost" className="text-muted-foreground">
					<Flag className="size-3.5" />
					<Trans>Report</Trans>
				</Button>
			</DialogTrigger>
			<DialogContent
				ref={contentRef}
				className="sm:max-w-md"
				style={
					report.isSuccess && heldHeight !== null
						? { minHeight: heldHeight }
						: undefined
				}
			>
				{report.isSuccess ? (
					<div className="flex flex-col gap-4 transition-opacity duration-200 starting:opacity-0 motion-reduce:transition-none">
						<DialogHeader className="my-auto">
							<DialogTitle>
								<Trans>Thanks, we got it</Trans>
							</DialogTitle>
							<DialogDescription>
								<Trans>
									Someone on the Paradev team will review this page. We only
									follow up if we need more from you.
								</Trans>
							</DialogDescription>
						</DialogHeader>
						<DialogFooter>
							<Button onClick={close}>
								<Trans>Close</Trans>
							</Button>
						</DialogFooter>
					</div>
				) : (
					<>
						<DialogHeader>
							<DialogTitle>
								<Trans>Report this page</Trans>
							</DialogTitle>
							<DialogDescription>
								<Trans>
									Tell us what is wrong with it. Reporting does not remove the
									page on its own.
								</Trans>
							</DialogDescription>
						</DialogHeader>

						<div className="flex flex-col gap-4">
							<div className="flex flex-col gap-2">
								<Label htmlFor="report-reason">
									<Trans>What is wrong?</Trans>
								</Label>
								<Select
									value={reason}
									onValueChange={(value) => {
										setReason(value as PageReportReason);
										setReasonMissing(false);
									}}
								>
									<SelectTrigger
										id="report-reason"
										ref={reasonRef}
										aria-invalid={reasonMissing}
										aria-describedby={
											reasonMissing ? "report-reason-error" : undefined
										}
									>
										<SelectValue
											placeholder={t({ message: "Pick a reason" })}
										/>
									</SelectTrigger>
									<SelectContent>
										{REPORT_REASONS.map(({ value, label }) => (
											<SelectItem key={value} value={value}>
												{translate(label)}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
								{reasonMissing && (
									<p
										id="report-reason-error"
										className="text-destructive text-sm"
									>
										<Trans>Pick a reason to send this report.</Trans>
									</p>
								)}
							</div>

							<div className="flex flex-col gap-2">
								<Label htmlFor="report-details">
									<Trans>Anything else? (optional)</Trans>
								</Label>
								<Textarea
									id="report-details"
									value={details}
									maxLength={4000}
									rows={4}
									onChange={(event) => setDetails(event.target.value)}
									placeholder={t({
										message: "What did you see on the page?",
									})}
								/>
							</div>

							{!signedIn && (
								<div className="flex flex-col gap-2">
									<Label htmlFor="report-email">
										<Trans>Your email (optional)</Trans>
									</Label>
									<Input
										id="report-email"
										type="email"
										value={email}
										onChange={(event) => setEmail(event.target.value)}
										placeholder={t({ message: "you@example.com" })}
									/>
								</div>
							)}

							{report.isError && (
								<p className="text-destructive text-sm">
									{errorMessage(report.error)}
								</p>
							)}
						</div>

						<DialogFooter>
							<Button variant="ghost" onClick={close}>
								<Trans>Cancel</Trans>
							</Button>
							<Button onClick={submit} disabled={report.isPending}>
								{report.isPending ? (
									<Trans>Sending…</Trans>
								) : (
									<Trans>Send report</Trans>
								)}
							</Button>
						</DialogFooter>
					</>
				)}
			</DialogContent>
		</Dialog>
	);
}
