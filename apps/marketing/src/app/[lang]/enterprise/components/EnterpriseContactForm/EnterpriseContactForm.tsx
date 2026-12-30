"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import { ArrowRight, CheckCircle2, Loader2 } from "lucide-react";
import { useState } from "react";
import { track } from "@/lib/analytics";
import { trackExternalFormSubmission } from "@/lib/analytics/external-tracking-runtime";
import { submitEnterpriseInquiry } from "../../actions";

export function EnterpriseContactForm() {
	const { t, i18n } = useLingui();
	const [formState, setFormState] = useState({
		name: "",
		role: "",
		company: "",
		email: "",
		phone: "",
		message: "",
		honeypot: "", // Hidden field for bot detection
	});
	const [status, setStatus] = useState<
		"idle" | "submitting" | "success" | "error"
	>("idle");
	const [errorMessage, setErrorMessage] = useState("");

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		setStatus("submitting");
		setErrorMessage("");

		try {
			const result = await submitEnterpriseInquiry(formState, i18n.locale);

			if (result.success) {
				trackExternalFormSubmission("enterprise", formState.email);
				track("enterprise_inquiry_submitted", { source: "enterprise" });
				setStatus("success");
			} else {
				setStatus("error");
				setErrorMessage(
					result.error ??
						t({
							message: "Something went wrong.",
						}),
				);
			}
		} catch (_error) {
			setStatus("error");
			setErrorMessage(
				t({
					message: "Something went wrong. Please try again.",
				}),
			);
		}
	};

	if (status === "success") {
		return (
			<div className="flex flex-col items-center justify-center py-16 text-center">
				<CheckCircle2 className="size-6 text-muted-foreground mb-4" />
				<p className="text-lg font-medium text-foreground">
					<Trans>Thanks for reaching out</Trans>
				</p>
				<p className="mt-2 text-sm text-muted-foreground">
					<Trans>We&apos;ll be in touch shortly.</Trans>
				</p>
			</div>
		);
	}

	return (
		<form onSubmit={handleSubmit} className="relative space-y-5">
			<div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
				<div>
					<label
						htmlFor="ent-name"
						className="mb-1.5 block text-sm font-medium"
					>
						<Trans>Full name</Trans>
					</label>
					<input
						id="ent-name"
						autoComplete="name"
						type="text"
						required
						value={formState.name}
						onChange={(e) =>
							setFormState((s) => ({ ...s, name: e.target.value }))
						}
						className="site-field"
					/>
				</div>

				<div>
					<label
						htmlFor="ent-role"
						className="mb-1.5 block text-sm font-medium"
					>
						<Trans>Role</Trans>
					</label>
					<input
						id="ent-role"
						autoComplete="organization-title"
						type="text"
						required
						value={formState.role}
						onChange={(e) =>
							setFormState((s) => ({ ...s, role: e.target.value }))
						}
						className="site-field"
					/>
				</div>
			</div>

			<div>
				<label
					htmlFor="ent-company"
					className="mb-1.5 block text-sm font-medium"
				>
					<Trans>Company</Trans>
				</label>
				<input
					id="ent-company"
					autoComplete="organization"
					type="text"
					required
					value={formState.company}
					onChange={(e) =>
						setFormState((s) => ({ ...s, company: e.target.value }))
					}
					className="site-field"
				/>
			</div>

			<div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
				<div>
					<label
						htmlFor="ent-email"
						className="mb-1.5 block text-sm font-medium"
					>
						<Trans>Company email</Trans>
					</label>
					<input
						id="ent-email"
						autoComplete="email"
						type="email"
						required
						value={formState.email}
						onChange={(e) =>
							setFormState((s) => ({ ...s, email: e.target.value }))
						}
						className="site-field"
					/>
				</div>

				<div>
					<label
						htmlFor="ent-phone"
						className="mb-1.5 block text-sm font-medium"
					>
						<Trans>Phone number</Trans>
					</label>
					<input
						id="ent-phone"
						autoComplete="tel"
						type="tel"
						value={formState.phone}
						onChange={(e) =>
							setFormState((s) => ({ ...s, phone: e.target.value }))
						}
						className="site-field"
					/>
				</div>
			</div>

			<div>
				<label
					htmlFor="ent-message"
					className="mb-1.5 block text-sm font-medium"
				>
					<Trans>What problem are you trying to solve?</Trans>
				</label>
				<textarea
					id="ent-message"
					rows={4}
					value={formState.message}
					onChange={(e) =>
						setFormState((s) => ({ ...s, message: e.target.value }))
					}
					className="site-field resize-y"
				/>
			</div>

			{/* Honeypot field - hidden from users, traps bots */}
			<input
				type="text"
				name="website"
				value={formState.honeypot}
				onChange={(e) =>
					setFormState((s) => ({ ...s, honeypot: e.target.value }))
				}
				tabIndex={-1}
				autoComplete="off"
				className="absolute left-0 top-0 opacity-0 pointer-events-none h-0 w-0"
				aria-hidden="true"
			/>

			{status === "error" && (
				<p className="text-sm text-red-700">{errorMessage}</p>
			)}

			<button
				type="submit"
				disabled={status === "submitting"}
				className="site-button"
			>
				{status === "submitting" ? (
					<>
						<Trans>Sending</Trans>
						<Loader2 className="size-3.5 animate-spin" />
					</>
				) : (
					<>
						<Trans>Send</Trans>
						<ArrowRight className="size-3.5" />
					</>
				)}
			</button>
		</form>
	);
}
