import { runStepsOnce } from "./run-steps-once";
import { POST_ONBOARDING_STEPS } from "./steps";

export const runPostOnboardingSetup = runStepsOnce(POST_ONBOARDING_STEPS);
