import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Page, PageHeader } from "@meldgrove/ui/page";
import { cn } from "@meldgrove/ui/utils";
import { useConfig } from "./me";

export type Crumb = { label: string; href?: string };

const SetCrumbs = createContext<(crumbs: Crumb[]) => void>(() => undefined);

export function useCrumbs() {
  const [crumbs, setCrumbs] = useState<Crumb[]>([]);
  return { crumbs, CrumbsProvider: SetCrumbs, setCrumbs };
}

export function useDocumentTitle(title: string) {
  const { appName } = useConfig();
  useEffect(() => {
    document.title = title ? `${title} · ${appName}` : appName;
  }, [title, appName]);
}

/** A page: its title, the tab's title and the breadcrumbs belong together. */
export function AppPage(props: {
  title: string;
  /** Shown instead of the title, e.g. a greeting. */
  heading?: ReactNode;
  description?: ReactNode;
  /** The pages above this one. */
  parents?: Crumb[];
  actions?: ReactNode;
  /** For text and forms. */
  narrow?: boolean;
  children: ReactNode;
}) {
  useDocumentTitle(props.title);
  const setCrumbs = useContext(SetCrumbs);
  const path = JSON.stringify([...(props.parents ?? []), { label: props.title }]);
  useEffect(() => {
    setCrumbs(JSON.parse(path) as Crumb[]);
    return () => setCrumbs([]);
  }, [path, setCrumbs]);
  return (
    <Page className={cn("pb-16", props.narrow ? "max-w-3xl" : "max-w-5xl")}>
      <PageHeader
        title={props.heading ?? props.title}
        description={props.description}
        actions={props.actions}
        // Long titles wrap instead of being cut.
        className="[&_h1]:overflow-visible [&_h1]:text-balance [&_h1]:whitespace-normal [&_p]:max-w-prose [&_p]:text-pretty sm:[&>div:last-child:not(:first-child)]:shrink-0"
      />
      {props.children}
    </Page>
  );
}
