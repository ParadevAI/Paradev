"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import { authClient } from "@superset/auth/client";
import {
	recordingMaskProps,
	recordingUnmaskProps,
} from "@superset/shared/posthog-privacy";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { Button } from "@superset/ui/button";
import { cn } from "@superset/ui/utils";
import { Loader2Icon } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { FaGithub } from "react-icons/fa";
import { FcGoogle } from "react-icons/fc";
import { env } from "@/env";
import { resolveCallbackUrl } from "../../utils/resolveCallbackUrl";

export default function SignUpPage() {
	"use no memo";
	const { t } = useLingui();
	const searchParams = useSearchParams();
	const callbackURL = resolveCallbackUrl({
		redirect: searchParams.get("redirect"),
		webUrl: env.NEXT_PUBLIC_WEB_URL,
		trustedOrigins: [env.NEXT_PUBLIC_API_URL],
		adminUrl: env.NEXT_PUBLIC_ADMIN_URL,
	});
	const [isLoadingGoogle, setIsLoadingGoogle] = useState(false);
	const [isLoadingGithub, setIsLoadingGithub] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const signUpWithGoogle = async () => {
		setIsLoadingGoogle(true);
		setError(null);

		try {
			const { error } = await authClient.signIn.social({
				provider: "google",
				callbackURL,
			});
			if (error) throw error;
		} catch (err) {
			console.error("Sign up failed:", err);
			setError(
				t({
					message: "Failed to sign up. Please try again.",
				}),
			);
			setIsLoadingGoogle(false);
		}
	};

	const signUpWithGithub = async () => {
		setIsLoadingGithub(true);
		setError(null);

		try {
			const { error } = await authClient.signIn.social({
				provider: "github",
				callbackURL,
			});
			if (error) throw error;
		} catch (err) {
			console.error("Sign up failed:", err);
			setError(
				t({
					message: "Failed to sign up. Please try again.",
				}),
			);
			setIsLoadingGithub(false);
		}
	};

	const isLoading = isLoadingGoogle || isLoadingGithub;

	return (
		<div
			{...recordingUnmaskProps}
			className="mx-auto flex w-full flex-col justify-center space-y-6 sm:w-[350px]"
		>
			<div className="flex flex-col space-y-2 text-center">
				<h1 className="text-2xl font-semibold tracking-tight">
					<Trans>Create an account</Trans>
				</h1>
				<div className="grid text-sm">
					<p
						className={cn(
							"text-muted-foreground [grid-area:1/1]",
							error && "invisible",
						)}
					>
						<Trans>Sign up to get started with Paradev</Trans>
					</p>
					<p
						{...recordingMaskProps}
						role="alert"
						className="text-destructive [grid-area:1/1]"
					>
						{error}
					</p>
				</div>
			</div>
			<div className="grid gap-4">
				<Button
					variant="outline"
					disabled={isLoading}
					onClick={signUpWithGithub}
					aria-busy={isLoadingGithub}
					className="w-full"
				>
					{isLoadingGithub ? (
						<SpinningIcon
							icon={Loader2Icon}
							aria-hidden
							className="mr-2 size-4 animate-spin"
						/>
					) : (
						<FaGithub className="mr-2 size-4" />
					)}
					{isLoadingGithub ? (
						<Trans>Opening GitHub…</Trans>
					) : (
						<Trans>Sign up with GitHub</Trans>
					)}
				</Button>
				<Button
					variant="outline"
					disabled={isLoading}
					onClick={signUpWithGoogle}
					aria-busy={isLoadingGoogle}
					className="w-full"
				>
					{isLoadingGoogle ? (
						<SpinningIcon
							icon={Loader2Icon}
							aria-hidden
							className="mr-2 size-4 animate-spin"
						/>
					) : (
						<FcGoogle className="mr-2 size-4" />
					)}
					{isLoadingGoogle ? (
						<Trans>Opening Google…</Trans>
					) : (
						<Trans>Sign up with Google</Trans>
					)}
				</Button>
				<p className="text-muted-foreground px-8 text-center text-sm">
					<Trans>
						By clicking continue, you agree to our{" "}
						<a
							href={`${env.NEXT_PUBLIC_MARKETING_URL}/terms`}
							target="_blank"
							rel="noopener noreferrer"
							className="hover:text-primary underline underline-offset-4"
						>
							Terms of Service
						</a>{" "}
						and{" "}
						<a
							href={`${env.NEXT_PUBLIC_MARKETING_URL}/privacy`}
							target="_blank"
							rel="noopener noreferrer"
							className="hover:text-primary underline underline-offset-4"
						>
							Privacy Policy
						</a>
						.
					</Trans>
				</p>
				<p className="text-center text-sm">
					<Trans>
						Already have an account?{" "}
						<Link
							href="/sign-in"
							className="hover:text-primary underline underline-offset-4"
						>
							Sign in
						</Link>
					</Trans>
				</p>
			</div>
		</div>
	);
}
