import type { ReactNode } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import { useErrorMessage } from "@membership/client/errors";
import { ErrorState, LoadingState } from "@meldgrove/ui/states";

export function LoadError(props: { error: unknown; onRetry?: () => void }) {
  const message = useErrorMessage();
  return <ErrorState error={new Error(message(props.error))} onRetry={props.onRetry} />;
}

/** Shows a query's data, or that it is loading or failed. Data stays visible when a refresh fails. */
export function Loaded<T>(props: {
  query: UseQueryResult<T>;
  loading?: ReactNode;
  children: (data: T) => ReactNode;
}) {
  const { query } = props;
  if (query.data !== undefined) return props.children(query.data);
  if (query.isError) return <LoadError error={query.error} onRetry={() => void query.refetch()} />;
  return props.loading ?? <LoadingState />;
}
