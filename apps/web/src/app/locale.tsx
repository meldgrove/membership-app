import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Locale } from "@membership/shared/dimensions";
import { UIProvider } from "@meldgrove/ui/i18n";
import { Button } from "@meldgrove/ui/button";
import { guessLocale, LocaleContext, rememberLocale, useLocale } from "@membership/client/i18n";
import { meQuery } from "./me";

const GuestLocale = createContext<(locale: Locale) => void>(() => undefined);

/** The person's language; before sign-in the one last used here, or the browser's. */
export function LocaleProvider({ children }: { children: ReactNode }) {
  const [guest, setGuest] = useState(guessLocale);
  const me = useQuery({ ...meQuery, enabled: false }).data;
  const locale = me?.locale ?? guest;
  useEffect(() => rememberLocale(locale), [locale]);
  return (
    <GuestLocale value={setGuest}>
      <LocaleContext value={locale}>
        <UIProvider locale={locale}>{children}</UIProvider>
      </LocaleContext>
    </GuestLocale>
  );
}

/** Changes the language before sign-in. The button is in the other language. */
export function GuestLocaleButton() {
  const setLocale = useContext(GuestLocale);
  const other = useLocale() === "de" ? "en" : "de";
  return (
    <Button
      type="button"
      variant="link"
      size="sm"
      lang={other}
      className="text-muted-foreground mx-auto w-fit"
      onClick={() => setLocale(other)}
    >
      {other === "de" ? "Auf Deutsch" : "In English"}
    </Button>
  );
}
