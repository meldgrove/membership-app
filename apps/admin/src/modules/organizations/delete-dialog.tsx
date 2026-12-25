import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import type { OrganizationDetail } from "@membership/shared/api/admin";
import { useErrorMessage } from "@membership/client/errors";
import { useT } from "@membership/client/i18n";
import { ConfirmDialog } from "@meldgrove/ui/confirm-dialog";
import { FormError, TextField } from "@/components/form-fields";
import { useDeleteOrganization } from "./api";
import { messages } from "./messages";

export function DeleteDialog(props: { organization: OrganizationDetail; onClose: () => void }) {
  const { id, name, people } = props.organization;
  const t = useT(messages);
  const errorMessage = useErrorMessage();
  const navigate = useNavigate();
  const remove = useDeleteOrganization(id);
  const [typed, setTyped] = useState("");
  const [mismatch, setMismatch] = useState(false);
  const confirm = async () => {
    if (typed.trim() !== name) {
      setMismatch(true);
      throw new Error("The typed name does not match");
    }
    await remove.mutateAsync(typed.trim());
    toast.success(t("deleted", { name }));
    void navigate({ to: "/organizations" });
  };
  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => !open && props.onClose()}
      title={t("delete")}
      description={`${t("deleteText", { name, count: people.length })} ${t("deleteHint")}`}
      confirmLabel={t("deleteSubmit")}
      destructive
      onConfirm={confirm}
    >
      <TextField
        label={<span className="wrap-break-word">{t("deleteConfirm", { name })}</span>}
        autoComplete="off"
        value={typed}
        error={mismatch ? t("deleteMismatch") : undefined}
        onChange={(event) => {
          setTyped(event.target.value);
          setMismatch(false);
        }}
      />
      <FormError message={remove.isError ? errorMessage(remove.error) : undefined} />
    </ConfirmDialog>
  );
}
