import { useState } from "react";
import { toast } from "sonner";
import { adminInviteSchema, type OrganizationDetail } from "@membership/shared/api/admin";
import type { MemberRole } from "@membership/shared/roles";
import { useT } from "@membership/client/i18n";
import { FormDialog } from "@/components/form-dialog";
import { LocaleField, SelectField, TextField } from "@/components/form-fields";
import { useMe } from "@/hooks/use-me";
import { useFormErrors } from "@/lib/form";
import { common } from "@/lib/texts";
import { useInvite } from "./api";
import { messages } from "./messages";

export function InviteDialog(props: { organization: OrganizationDetail; onClose: () => void }) {
  const t = useT(messages);
  const tc = useT(common);
  const me = useMe();
  const invite = useInvite(props.organization.id);
  const errors = useFormErrors();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<MemberRole>("member");
  const [locale, setLocale] = useState(me.locale);
  const submit = () => {
    const input = errors.check(adminInviteSchema, { name, email, role, locale });
    if (!input) return;
    invite.mutate(input, {
      onSuccess: () => {
        toast.success(t("invitedToast", { email: input.email }));
        props.onClose();
      },
      onError: (error) => errors.fail(error, { email_taken: "email" }),
    });
  };
  return (
    <FormDialog
      title={t("inviteTitle")}
      description={t("inviteText")}
      submitLabel={t("inviteSubmit")}
      pending={invite.isPending}
      error={errors.form}
      onSubmit={submit}
      onClose={props.onClose}
    >
      <TextField
        label={tc("email")}
        type="email"
        autoComplete="off"
        value={email}
        error={errors.fields.email}
        onChange={(event) => setEmail(event.target.value)}
      />
      <TextField
        label={tc("name")}
        autoComplete="off"
        value={name}
        error={errors.fields.name}
        onChange={(event) => setName(event.target.value)}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          label={tc("role")}
          value={role}
          onChange={setRole}
          options={[
            { value: "member", label: tc("member") },
            { value: "lead", label: tc("lead") },
          ]}
        />
        <LocaleField value={locale} onChange={setLocale} />
      </div>
    </FormDialog>
  );
}
