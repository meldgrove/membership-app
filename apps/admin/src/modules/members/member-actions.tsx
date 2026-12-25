import { useState } from "react";
import { MoreHorizontal } from "lucide-react";
import { toast } from "sonner";
import type { MemberRow } from "@membership/shared/api/admin";
import { useErrorMessage } from "@membership/client/errors";
import { useT } from "@membership/client/i18n";
import { Button } from "@meldgrove/ui/button";
import { ConfirmDialog } from "@meldgrove/ui/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@meldgrove/ui/dropdown-menu";
import { common } from "@/lib/texts";
import { useMemberActions } from "./api";
import { messages } from "./messages";

export function MemberActions({ member }: { member: MemberRow }) {
  const t = useT(messages);
  const tc = useT(common);
  const errorMessage = useErrorMessage();
  const { setRole, resend, remove } = useMemberActions(member.id);
  const [removing, setRemoving] = useState(false);
  const name = member.name || member.email;
  const organization = member.organization.name;
  const lead = member.role === "lead";
  const report = (text: string) => ({
    onSuccess: () => toast.success(text),
    onError: (error: unknown) => toast.error(errorMessage(error)),
  });
  return (
    <>
      {/* Not modal: a menu that opens a dialog would leave the page unclickable afterwards. */}
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={tc("actionsFor", { name })}>
            <MoreHorizontal aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {member.status === "invited" ? (
            <DropdownMenuItem onSelect={() => resend.mutate(undefined, report(t("resent", { name })))}>
              {t("resend")}
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem
            onSelect={() =>
              setRole.mutate(lead ? "member" : "lead", report(t(lead ? "nowMember" : "nowLead", { name })))
            }
          >
            {t(lead ? "makeMember" : "makeLead")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={() => setRemoving(true)}>
            {t("remove")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={removing}
        onOpenChange={setRemoving}
        title={t("removeTitle", { name })}
        description={t(member.status === "invited" ? "removeInvited" : "removeText", { organization })}
        confirmLabel={t("removeSubmit")}
        destructive
        onConfirm={() => remove.mutateAsync(undefined, report(t("removed", { name })))}
      />
    </>
  );
}
