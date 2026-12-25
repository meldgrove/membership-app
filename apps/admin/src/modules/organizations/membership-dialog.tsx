import { useState } from "react";
import { toast } from "sonner";
import { updateOrganizationSchema, type OrganizationDetail } from "@membership/shared/api/admin";
import { useT } from "@membership/client/i18n";
import { FormDialog } from "@/components/form-dialog";
import { TextField } from "@/components/form-fields";
import { useFormErrors } from "@/lib/form";
import { common } from "@/lib/texts";
import { useUpdateOrganization } from "./api";
import { messages } from "./messages";

export function MembershipDialog(props: { organization: OrganizationDetail; onClose: () => void }) {
  const { organization } = props;
  const t = useT(messages);
  const tc = useT(common);
  const update = useUpdateOrganization(organization.id);
  const errors = useFormErrors();
  const [form, setForm] = useState({
    name: organization.name,
    seats: String(organization.seats),
    membershipStart: organization.membershipStart,
    membershipEnd: organization.membershipEnd ?? "",
  });
  const field = (key: keyof typeof form) => ({
    value: form[key],
    error: errors.fields[key],
    onChange: (event: { target: { value: string } }) => setForm({ ...form, [key]: event.target.value }),
  });
  const submit = () => {
    const input = errors.check(updateOrganizationSchema, {
      ...form,
      seats: Number(form.seats),
      membershipEnd: form.membershipEnd || null,
    });
    if (!input) return;
    update.mutate(input, {
      onSuccess: () => {
        toast.success(tc("saved"));
        props.onClose();
      },
      onError: (error) => errors.fail(error),
    });
  };
  return (
    <FormDialog
      title={t("editMembership")}
      description={t("editMembershipText", { name: organization.name })}
      submitLabel={tc("save")}
      pending={update.isPending}
      error={errors.form}
      onSubmit={submit}
      onClose={props.onClose}
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField label={tc("name")} fieldClassName="sm:col-span-3" {...field("name")} />
        <TextField label={t("seats")} type="number" min={1} inputMode="numeric" {...field("seats")} />
        <TextField label={t("start")} type="date" {...field("membershipStart")} />
        <TextField label={t("lastDay")} type="date" hint={t("lastDayHint")} {...field("membershipEnd")} />
      </div>
    </FormDialog>
  );
}
