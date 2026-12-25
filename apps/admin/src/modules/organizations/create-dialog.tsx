import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { newOrganizationSchema } from "@membership/shared/api/admin";
import { useT } from "@membership/client/i18n";
import { FieldLegend, FieldSet } from "@meldgrove/ui/field";
import { FormDialog } from "@/components/form-dialog";
import { LocaleField, TextAreaField, TextField } from "@/components/form-fields";
import { useMe } from "@/hooks/use-me";
import { today, yearFrom } from "@/lib/dates";
import { useFormErrors } from "@/lib/form";
import { common } from "@/lib/texts";
import { useCreateOrganization } from "./api";
import { messages } from "./messages";

export function CreateDialog(props: { onClose: () => void }) {
  const t = useT(messages);
  const tc = useT(common);
  const me = useMe();
  const navigate = useNavigate();
  const create = useCreateOrganization();
  const errors = useFormErrors();
  const [form, setForm] = useState(() => ({
    name: "",
    seats: "10",
    membershipStart: today(),
    membershipEnd: yearFrom(today()),
    notes: "",
  }));
  const [lead, setLead] = useState({ name: "", email: "", locale: me.locale });
  const field = (key: keyof typeof form) => ({
    value: form[key],
    error: errors.fields[key],
    onChange: (event: { target: { value: string } }) => setForm({ ...form, [key]: event.target.value }),
  });

  const submit = () => {
    const input = errors.check(newOrganizationSchema, {
      ...form,
      seats: Number(form.seats),
      membershipEnd: form.membershipEnd || null,
      lead,
    });
    if (!input) return;
    create.mutate(input, {
      onSuccess: (organization) => {
        toast.success(t("created", { name: organization.name }));
        props.onClose();
        void navigate({ to: `/organizations/${organization.id}` });
      },
      onError: (error) => errors.fail(error, { email_taken: "lead.email" }),
    });
  };

  return (
    <FormDialog
      title={t("create")}
      description={t("createText")}
      submitLabel={t("createSubmit")}
      pending={create.isPending}
      error={errors.form}
      onSubmit={submit}
      onClose={props.onClose}
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField label={tc("name")} fieldClassName="sm:col-span-3" autoComplete="off" {...field("name")} />
        <TextField label={t("seats")} type="number" min={1} inputMode="numeric" {...field("seats")} />
        <TextField label={t("start")} type="date" {...field("membershipStart")} />
        <TextField label={t("lastDay")} type="date" hint={t("lastDayHint")} {...field("membershipEnd")} />
      </div>
      <FieldSet className="gap-4">
        <FieldLegend variant="label" className="mb-4 border-t pt-4 w-full">
          {t("leadLegend")}
        </FieldLegend>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label={t("leadName")}
            autoComplete="off"
            value={lead.name}
            error={errors.fields["lead.name"]}
            onChange={(event) => setLead({ ...lead, name: event.target.value })}
          />
          <LocaleField value={lead.locale} onChange={(locale) => setLead({ ...lead, locale })} />
          <TextField
            label={tc("email")}
            type="email"
            fieldClassName="sm:col-span-2"
            autoComplete="off"
            value={lead.email}
            error={errors.fields["lead.email"]}
            onChange={(event) => setLead({ ...lead, email: event.target.value })}
          />
        </div>
      </FieldSet>
      <TextAreaField label={t("notes")} hint={t("notesHint")} rows={2} {...field("notes")} />
    </FormDialog>
  );
}
