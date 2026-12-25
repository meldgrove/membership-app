import type { ComponentProps, ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import type { UseQueryResult } from "@tanstack/react-query";
import { CircleAlert } from "lucide-react";
import { Button } from "@meldgrove/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@meldgrove/ui/card";
import { EmptyState, LoadingState } from "@meldgrove/ui/states";
import { cn } from "@meldgrove/ui/utils";
import { ApiError } from "@membership/client/api";
import { useErrorMessage } from "@membership/client/errors";
import { useT } from "@membership/client/i18n";
import { useDocumentTitle } from "@/app/page";
import { common } from "@/lib/common";

/** An error in plain words, with a retry where it can help. */
export function ErrorView({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const t = useT(common);
  const message = useErrorMessage();
  // 422: the id in the address is not one.
  const gone = error instanceof ApiError && [404, 422].includes(error.status);
  useDocumentTitle(t(gone ? "notFound" : "failed"));
  if (gone)
    return (
      <EmptyState
        title={t("notFound")}
        description={t("notFoundText")}
        action={
          <Button asChild variant="outline">
            <Link to="/">{t("toStart")}</Link>
          </Button>
        }
      />
    );
  return (
    <EmptyState
      icon={<CircleAlert />}
      title={t("failed")}
      description={message(error)}
      action={
        onRetry ? (
          <Button variant="outline" onClick={onRetry}>
            {t("retry")}
          </Button>
        ) : null
      }
    />
  );
}

/** Loading, error or the data. Data that is already there stays when a refresh fails. */
export function QueryView<T>(props: { query: UseQueryResult<T>; children: (data: T) => ReactNode }) {
  const { query } = props;
  if (query.data !== undefined) return props.children(query.data);
  if (query.isError) return <ErrorView error={query.error} onRetry={() => void query.refetch()} />;
  return <LoadingState />;
}

/** A card with a heading. */
export function Section(props: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <Card className={cn("gap-4", props.className)}>
      <CardHeader>
        <CardTitle>
          <h2 className="leading-snug">{props.title}</h2>
        </CardTitle>
        {props.description ? (
          <CardDescription className="max-w-prose text-pretty max-sm:col-span-full">
            {props.description}
          </CardDescription>
        ) : null}
        {props.action ? (
          <CardAction className="max-sm:row-span-1 max-sm:row-start-1">{props.action}</CardAction>
        ) : null}
      </CardHeader>
      {props.children ? <CardContent>{props.children}</CardContent> : null}
    </Card>
  );
}

/** Something to know, with an icon. Not an alarm: screen readers read it in place. */
export function Notice(props: {
  icon: ReactNode;
  title?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div
      role="note"
      className={cn(
        "bg-muted/50 flex gap-3 rounded-lg border px-4 py-3 text-sm [&>svg]:mt-0.5 [&>svg]:size-4 [&>svg]:shrink-0",
        props.className,
      )}
    >
      {props.icon}
      <div className="min-w-0 space-y-1">
        {props.title ? <p className="font-medium">{props.title}</p> : null}
        <div className="text-muted-foreground max-w-prose space-y-1 text-pretty">{props.children}</div>
      </div>
    </div>
  );
}

/** A link in running text or a list. */
export function TextLink({
  className,
  ...props
}: Omit<ComponentProps<"a">, "href"> & { to: string; search?: Record<string, string>; hash?: string }) {
  return (
    <Link
      className={cn(
        "focus-visible:ring-ring/50 rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-[3px]",
        className,
      )}
      {...props}
    />
  );
}
