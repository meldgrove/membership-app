import { createContext, useCallback, useContext } from "react";
import type { Locale, LocalizedText } from "@membership/shared/dimensions";

/**
 * Texts in German and English. Each module keeps its catalog next to its code:
 *
 *   const messages = defineMessages({
 *     de: { title: "Team", people: "{count} Personen", people_one: "1 Person" },
 *     en: { title: "Team", people: "{count} people", people_one: "1 person" },
 *   });
 *   const t = useT(messages);  t("people", { count: 3 })
 *
 * TypeScript checks that both languages have the same keys. When `count` is
 * 1, a key `<key>_one` wins if the catalog has it.
 */
type Catalog = Record<string, string>;
export type Messages<T extends Catalog> = { de: T; en: { [K in keyof T]: string } };

export function defineMessages<T extends Catalog>(messages: Messages<T>): Messages<T> {
  return messages;
}

export const LocaleContext = createContext<Locale>("de");
export const useLocale = () => useContext(LocaleContext);

export type Translate<T extends Catalog> = (
  key: keyof T & string,
  params?: Record<string, string | number>,
) => string;

export function translate<T extends Catalog>(messages: Messages<T>, locale: Locale): Translate<T> {
  const catalog = messages[locale] as Catalog;
  return (key, params) => {
    const one = params && Number(params.count) === 1 ? catalog[`${key}_one`] : undefined;
    const template = one ?? catalog[key] ?? key;
    return template.replace(/\{(\w+)\}/g, (match, name: string) =>
      params && name in params ? String(params[name]) : match,
    );
  };
}

export function useT<T extends Catalog>(messages: Messages<T>): Translate<T> {
  const locale = useLocale();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- translate() returns a new function each time
  return useCallback(translate(messages, locale), [messages, locale]);
}

/** Picks the current language of a text from the server. */
export function useLocalized() {
  const locale = useLocale();
  return useCallback((text: LocalizedText) => text[locale], [locale]);
}

const STORAGE_KEY = "membership.locale";

/** The language before anyone signed in: the last one used here, else the browser's. */
export function guessLocale(): Locale {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === "de" || stored === "en") return stored;
  } catch {
    // Storage can be blocked.
  }
  return navigator.language.toLowerCase().startsWith("de") ? "de" : "en";
}

export function rememberLocale(locale: Locale) {
  document.documentElement.lang = locale;
  try {
    localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    // Storage can be blocked.
  }
}
