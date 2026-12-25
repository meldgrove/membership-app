import { createRoute } from "@tanstack/react-router";
import { AppTile } from "@membership/client/app-tile";
import { defineMessages, useT } from "@membership/client/i18n";
import { Button } from "@meldgrove/ui/button";
import { SignInPage } from "@meldgrove/ui/sign-in-page";
import { startSignIn } from "@/lib/session";
import { REPOSITORY_URL } from "@/lib/repository";
import { rootRoute } from "./root";

const messages = defineMessages({
  de: {
    tagline: "Der Arbeitsplatz des Teams, das die Community betreut.",
    signedOutTitle: "Du bist abgemeldet",
    signedOutText: "Bis bald! In der Community-App bist du vielleicht noch angemeldet.",
    signInAgain: "Neu anmelden",
    failedTitle: "Die Anmeldung hat nicht geklappt",
    failedText: "Vielleicht hat es zu lange gedauert, oder dein Konto hat keinen Zugang zum Admin-Bereich.",
    failedHelp:
      "Versuche es noch einmal mit deinem Passkey. Klappt es wieder nicht, frage eine Person mit der Rolle Superadmin.",
    tryAgain: "Noch einmal anmelden",
  },
  en: {
    tagline: "The workplace of the team that runs the community.",
    signedOutTitle: "You are signed out",
    signedOutText: "See you soon! You may still be signed in to the community app.",
    signInAgain: "Sign in again",
    failedTitle: "Signing in did not work",
    failedText: "It may have taken too long, or your account has no access to the admin area.",
    failedHelp: "Try again with your passkey. If it still fails, ask someone with the superadmin role.",
    tryAgain: "Try again",
  },
});

const app = { name: "Community Admin", icon: AppTile() };

function SignedOut() {
  const t = useT(messages);
  return (
    <SignInPage
      app={app}
      tagline={t("tagline")}
      repositoryUrl={REPOSITORY_URL}
      title={t("signedOutTitle")}
      description={t("signedOutText")}
    >
      <Button onClick={() => startSignIn("/")}>{t("signInAgain")}</Button>
    </SignInPage>
  );
}

function SignInFailed() {
  const t = useT(messages);
  return (
    <SignInPage
      app={app}
      tagline={t("tagline")}
      repositoryUrl={REPOSITORY_URL}
      title={t("failedTitle")}
      description={t("failedText")}
    >
      <p className="text-muted-foreground text-sm">{t("failedHelp")}</p>
      <Button onClick={() => startSignIn("/")}>{t("tryAgain")}</Button>
    </SignInPage>
  );
}

export const signedOutRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/signed-out",
  component: SignedOut,
});
export const signInFailedRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/sign-in-failed",
  component: SignInFailed,
});
