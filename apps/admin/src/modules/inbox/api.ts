import { useCallback } from "react";
import {
  keepPreviousData,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";
import type { z } from "zod";
import type { AdminNames, Inbox, InboxItem, updateInboxSchema } from "@membership/shared/api/admin";
import { api } from "@membership/client/api";
import { useErrorMessage } from "@membership/client/errors";
import { useFormatter } from "@membership/client/format";
import { useT } from "@membership/client/i18n";
import { pageRange } from "@/lib/search";
import { common } from "@/lib/texts";
import type { InboxSearch } from "./filters";
import { messages } from "./messages";

export type InboxChange = z.input<typeof updateInboxSchema>;

// Every entry below "inbox" holds an Inbox, so a change can go through all of them.
const inboxQuery = (search: InboxSearch, size?: number) => {
  const query = {
    status: search.status ?? "open",
    type: search.type,
    mine: search.mine,
    ...pageRange(search.page, size),
  };
  return queryOptions({
    queryKey: ["inbox", query],
    queryFn: ({ signal }) => api.get<Inbox>("/inbox", query, { signal }),
    refetchInterval: 60_000,
  });
};

export const useInbox = (search: InboxSearch) =>
  useQuery({ ...inboxQuery(search), placeholderData: keepPreviousData });

/** The number next to "Inbox" in the sidebar. */
export const useOpenCount = () =>
  useQuery({ ...inboxQuery({}, 1), select: (inbox) => inbox.counts.open }).data;

export const useAdminNames = () =>
  useQuery({
    queryKey: ["admins", "names"],
    queryFn: () => api.get<AdminNames>("/admins/names"),
    staleTime: 300_000,
    select: (data) => data.admins,
  });

/** The item after a change, before the server has answered. */
export function changedItem(item: InboxItem, change: InboxChange, names: AdminNames["admins"]): InboxItem {
  if ("assigneeId" in change)
    return { ...item, assignee: names.find((admin) => admin.id === change.assigneeId) ?? null };
  return { ...item, status: change.status, snoozedUntil: change.status === "snoozed" ? change.until : null };
}

/** The list after a change: an item that got another status leaves it, and the counts follow. */
export function changedInbox(inbox: Inbox, before: InboxItem, after: InboxItem): Inbox {
  const counts = { ...inbox.counts };
  const types = { ...inbox.types };
  const moved = before.status !== after.status;
  if (moved) {
    counts[before.status] -= 1;
    counts[after.status] += 1;
    if (before.status === "open") types[before.type] = Math.max(0, (types[before.type] ?? 0) - 1);
    if (after.status === "open") types[after.type] = (types[after.type] ?? 0) + 1;
  }
  const listed = inbox.items.some((item) => item.id === before.id);
  return {
    counts,
    types,
    total: moved && listed ? inbox.total - 1 : inbox.total,
    items: moved
      ? inbox.items.filter((item) => item.id !== before.id)
      : inbox.items.map((item) => (item.id === after.id ? after : item)),
  };
}

const refresh = (queryClient: QueryClient) =>
  Promise.all([
    queryClient.invalidateQueries({ queryKey: ["inbox"] }),
    queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
  ]);

/** Changes an item at once and tells the server; every change of status can be undone from its toast. */
export function useChangeItem() {
  const queryClient = useQueryClient();
  const names = useAdminNames().data;
  const t = useT(messages);
  const tc = useT(common);
  const format = useFormatter();
  const errorMessage = useErrorMessage();
  const { mutate } = useMutation({
    mutationFn: ({ item, change }: { item: InboxItem; change: InboxChange }) =>
      api.patch<InboxItem>(`/inbox/${item.id}`, change),
    onMutate: async ({ item, change }) => {
      await queryClient.cancelQueries({ queryKey: ["inbox"] });
      const before = queryClient.getQueriesData<Inbox>({ queryKey: ["inbox"] });
      queryClient.setQueriesData<Inbox>(
        { queryKey: ["inbox"] },
        (inbox) => inbox && changedInbox(inbox, item, changedItem(item, change, names ?? [])),
      );
      return { before };
    },
    onError: (error, _variables, context) => {
      for (const [key, inbox] of context?.before ?? []) queryClient.setQueryData(key, inbox);
      toast.error(errorMessage(error));
    },
    onSettled: () => refresh(queryClient),
  });

  return useCallback(
    (item: InboxItem, change: InboxChange) => {
      mutate({ item, change });
      if (!("status" in change)) return;
      const undo: InboxChange =
        item.status === "snoozed" && item.snoozedUntil
          ? { status: "snoozed", until: item.snoozedUntil }
          : { status: item.status === "done" ? "done" : "open" };
      const text =
        change.status === "done"
          ? t("nowDone")
          : change.status === "open"
            ? t("nowOpen")
            : t("nowSnoozed", { date: format.date(change.until) });
      toast.success(text, {
        // One toast per item: "done" after "undo" replaces the old one.
        id: item.id,
        action: {
          label: tc("undo"),
          onClick: () => mutate({ item: changedItem(item, change, []), change: undo }),
        },
      });
    },
    [mutate, t, tc, format],
  );
}
