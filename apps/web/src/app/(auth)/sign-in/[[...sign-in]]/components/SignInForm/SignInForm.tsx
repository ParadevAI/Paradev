"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import { authClient } from "@superset/auth/client";
import {
	DEV_EMAIL,
	DEV_NAME,
	DEV_PASSWORD,
} from "@superset/shared/dev-credentials";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { Button } from "@superset/ui/button";
import { cn } from "@superset/ui/utils";
import { Loader2Icon } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { FaGithub } from "react-icons/fa";
import { FcGoogle } from "react-icons/fc";
import { env } from "@/env";
import { resolveCallbackUrl } from "../../../../utils/resolveCallbackUrl";

const LAST_USED_METHOD_KEY = "superset-last-auth-method";
const ERROR_CODE = /^[A-Za-z0-9_-]{1,64}$/;

type AuthMethod = "github" | "google" | "dev";

function readLastUsedMethod(): AuthMethod | null {
	try {
		const stored = window.localStorage.getItem(LAST_USED_METHOD_KEY);
		return stored === "github" || stored === "google" || stored === "dev"
			? stored
			: null;
	} catch {
		return null;
	}
}

function rememberLastUsedMethod(method: AuthMethod) {
	try {
		window.localStorage.setItem(LAST_USED_METHOD_KEY, method);
	} catch {
		// localStorage unavailable; skip persisting
	}
}

export function SignInForm({
	redirect,
	callbackErrorParam,
	connectorName,
	sessionExpired,
}: {
	redirect: string | null;
	callbackErrorParam: string | null;
	connectorName: string | null;
	sessionExpired: boolean;
}) {
	const { t } = useLingui();
	const callbackURL = resolveCallbackUrl({
		redirect,
		webUrl: env.NEXT_PUBLIC_WEB_URL,
		trustedOrigins: [env.NEXT_PUBLIC_API_URL],
		adminUrl: env.NEXT_PUBLIC_ADMIN_URL,
	});

	const callbackError =
		callbackErrorParam && ERROR_CODE.test(callbackErrorParam)
			? callbackErrorParam
			: null;

	const [isLoadingGoogle, setIsLoadingGoogle] = useState(false);
	const [isLoadingGithub, setIsLoadingGithub] = useState(false);
	const [error, setError] = useState<string | null>(() => {
		if (!callbackError) return null;
		if (callbackError === "state_mismatch") {
			return t({
				message: "Open this page in Safari or Chrome.",
			});
		}
		if (callbackError === "account_not_linked") {
			return t({
				message:
					"This email is already registered with another sign-in method, and the provider did not confirm it as verified. Sign in with the method you used before.",
			});
		}
		const reason = callbackError;
		return t({
			message: `Sign-in failed (${reason}). Please try again.`,
		});
	});
	const [lastUsedMethod, setLastUsedMethod] = useState<AuthMethod | null>(null);

	useEffect(() => {
		setLastUsedMethod(readLastUsedMethod());
	}, []);

	const signInWithGoogle = async () => {
		setIsLoadingGoogle(true);
		setError(null);
		rememberLastUsedMethod("google");

		try {
			const { error } = await authClient.signIn.social({
				provider: "google",
				callbackURL,
			});
			if (error) throw error;
		} catch (err) {
			console.error("Sign in failed:", err);
			setError(
				t({
					message: "Failed to sign in. Please try again.",
				}),
			);
			setIsLoadingGoogle(false);
		}
	};

	const signInWithGithub = async () => {
		setIsLoadingGithub(true);
		setError(null);
		rememberLastUsedMethod("github");

		try {
			const { error } = await authClient.signIn.social({
				provider: "github",
				callbackURL,
			});
			if (error) throw error;
		} catch (err) {
			console.error("Sign in failed:", err);
			setError(
				t({
					message: "Failed to sign in. Please try again.",
				}),
			);
			setIsLoadingGithub(false);
		}
	};

	const [isLoadingDev, setIsLoadingDev] = useState(false);

	const signInAsDev = async () => {
		setIsLoadingDev(true);
		setError(null);
		rememberLastUsedMethod("dev");

		try {
			let res = await authClient.signIn.email({
				email: DEV_EMAIL,
				password: DEV_PASSWORD,
			});
			if (res.error) {
				const signUpRes = await authClient.signUp.email({
					email: DEV_EMAIL,
					password: DEV_PASSWORD,
					name: DEV_NAME,
				});
				if (signUpRes.error) throw new Error(signUpRes.error.message);
				res = await authClient.signIn.email({
					email: DEV_EMAIL,
					password: DEV_PASSWORD,
				});
			}
			if (res.error) throw new Error(res.error.message);
			window.location.href = callbackURL;
		} catch (err) {
			console.error("Dev sign in failed:", err);
			setError(
				err instanceof Error
					? err.message
					: t({ message: "Dev sign-in failed" }),
			);
			setIsLoadingDev(false);
		}
	};

	const isLoading = isLoadingGoogle || isLoadingGithub || isLoadingDev;

	const lastUsedBadge = (
		<span className="bg-muted text-muted-foreground shrink-0 rounded-full px-2 py-0.5 text-xs">
			<Trans>Last used</Trans>
		</span>
	);

	return (
		<div className="mx-auto flex w-full flex-col justify-center space-y-6 max-w-[350px]">
			<div className="flex flex-col space-y-2 text-center">
				<h1 className="text-2xl font-semibold tracking-tight">
					{connectorName ? (
						<Trans>Sign in to connect {connectorName}</Trans>
					) : (
						<Trans>Welcome back</Trans>
					)}
				</h1>
				<div className="grid text-sm">
					<p
						className={cn(
							"text-muted-foreground [grid-area:1/1]",
							error && "invisible",
						)}
					>
						{connectorName && sessionExpired ? (
							<Trans>
								Your Paradev session in this browser has expired. Sign in again
								to continue to {connectorName}.
							</Trans>
						) : connectorName ? (
							<Trans>
								This browser is not signed in to Paradev. Sign in to continue to{" "}
								{connectorName}.
							</Trans>
						) : sessionExpired ? (
							<Trans>
								Your Paradev session in this browser has expired. Sign in again
								to continue.
							</Trans>
						) : (
							<Trans>Sign in to continue to Paradev</Trans>
						)}
					</p>
					<p
						role="alert"
						className="text-destructive text-balance [grid-area:1/1]"
					>
						{error}
					</p>
				</div>
			</div>
			<div className="grid gap-3 sm:gap-4">
				{process.env.NODE_ENV === "development" && (
					<Button
						variant="outline"
						disabled={isLoading}
						onClick={signInAsDev}
						className="h-auto min-h-11 w-full whitespace-normal sm:min-h-9"
					>
						{isLoadingDev ? (
							<Trans>Signing in...</Trans>
						) : (
							<Trans>Sign in as Local Admin (dev)</Trans>
						)}
						{lastUsedMethod === "dev" && lastUsedBadge}
					</Button>
				)}
				<Button
					variant="outline"
					disabled={isLoading}
					onClick={signInWithGithub}
					aria-busy={isLoadingGithub}
					className="h-auto min-h-11 w-full whitespace-normal sm:min-h-9"
				>
					{isLoadingGithub ? (
						<SpinningIcon
							icon={Loader2Icon}
							aria-hidden
							className="size-4 animate-spin"
						/>
					) : (
						<FaGithub className="size-4" />
					)}
					{isLoadingGithub ? (
						<Trans>Opening GitHub…</Trans>
					) : (
						<Trans>Sign in with GitHub</Trans>
					)}
					{lastUsedMethod === "github" && lastUsedBadge}
				</Button>
				<Button
					variant="outline"
					disabled={isLoading}
					onClick={signInWithGoogle}
					aria-busy={isLoadingGoogle}
					className="h-auto min-h-11 w-full whitespace-normal sm:min-h-9"
				>
					{isLoadingGoogle ? (
						<SpinningIcon
							icon={Loader2Icon}
							aria-hidden
							className="size-4 animate-spin"
						/>
					) : (
						<FcGoogle className="size-4" />
					)}
					{isLoadingGoogle ? (
						<Trans>Opening Google…</Trans>
					) : (
						<Trans>Sign in with Google</Trans>
					)}
					{lastUsedMethod === "google" && lastUsedBadge}
				</Button>
				<p className="text-muted-foreground text-center text-sm text-balance sm:px-8">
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
						Don&apos;t have an account?{" "}
						<Link
							href="/sign-up"
							className="hover:text-primary underline underline-offset-4"
						>
							Sign up
						</Link>
					</Trans>
				</p>
			</div>
		</div>
	);
}
