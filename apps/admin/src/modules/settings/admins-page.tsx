import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { MoreHorizontal, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { newAdminSchema, type AdminRow } from "@membership/shared/api/admin";
import type { AdminRole } from "@membership/shared/roles";
import { useErrorMessage } from "@membership/client/errors";
import { defineMessages, useT } from "@membership/client/i18n";
import { Badge } from "@meldgrove/ui/badge";
import { Button } from "@meldgrove/ui/button";
import { Card } from "@meldgrove/ui/card";
import { ConfirmDialog } from "@meldgrove/ui/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@meldgrove/ui/dropdown-menu";
import { Page, PageHeader } from "@meldgrove/ui/page";
import { DataTable, type Column } from "@/components/data-table";
import { FormDialog } from "@/components/form-dialog";
import { LocaleField, SelectField, TextField } from "@/components/form-fields";
import { Loaded } from "@/components/load-error";
import { Moment, StatusBadge } from "@/components/status";
import { useMe } from "@/hooks/use-me";
import { useFormErrors } from "@/lib/form";
import { common } from "@/lib/texts";
import { adminsQuery, useChangeAdmins } from "./api";

const messages = defineMessages({
  de: {
    title: "Admins",
    description: "Wer diesen Admin-Bereich benutzen darf. Hinein kommt man nur mit einem Passkey.",
    add: "Admin hinzufügen",
    addText: "Die Person bekommt eine E-Mail. Hat sie schon ein Konto in der Community, behält sie es.",
    addSubmit: "Hinzufügen und einladen",
    added: "{email} hat jetzt Zugang",
    roleHint:
      "Superadmins verwalten zusätzlich Admins und Runden, sehen das Protokoll und können Organisationen löschen.",
    passkeys: "Passkeys",
    noPasskey: "Noch keiner",
    lastSignIn: "Letzte Anmeldung",
    you: "Du",
    makeSuperadmin: "Zum Superadmin machen",
    makeAdmin: "Zum Admin machen",
    roleChanged: "Rolle geändert",
    remove: "Zugang entziehen",
    removeTitle: "{name} den Zugang entziehen?",
    removeText:
      "Der Zugang zum Admin-Bereich endet sofort. Ein Konto ohne Organisation wird dabei gelöscht, ein Mitglied behält sein Konto in der Community.",
    removed: "{name} hat keinen Zugang mehr",
  },
  en: {
    title: "Admins",
    description: "Who may use this admin area. The only way in is a passkey.",
    add: "Add admin",
    addText: "The person gets an email. If they already have an account in the community, they keep it.",
    addSubmit: "Add and invite",
    added: "{email} has access now",
    roleHint: "Superadmins also manage admins and rounds, see the log and can delete organizations.",
    passkeys: "Passkeys",
    noPasskey: "None yet",
    lastSignIn: "Last sign-in",
    you: "You",
    makeSuperadmin: "Make superadmin",
    makeAdmin: "Make admin",
    roleChanged: "Role changed",
    remove: "Remove access",
    removeTitle: "Remove the access of {name}?",
    removeText:
      "Access to the admin area ends right away. An account without an organization is deleted; a member keeps their account in the community.",
    removed: "{name} no longer has access",
  },
});

function AddDialog(props: { onClose: () => void }) {
  const t = useT(messages);
  const tc = useT(common);
  const me = useMe();
  const change = useChangeAdmins();
  const errors = useFormErrors();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<AdminRole>("admin");
  const [locale, setLocale] = useState(me.locale);
  const submit = () => {
    const admin = errors.check(newAdminSchema, { email, name, role, locale });
    if (!admin) return;
    change.mutate(
      { type: "add", admin },
      {
        onSuccess: () => {
          toast.success(t("added", { email: admin.email }));
          props.onClose();
        },
        onError: (error) => errors.fail(error, { email_taken: "email" }),
      },
    );
  };
  return (
    <FormDialog
      title={t("add")}
      description={t("addText")}
      submitLabel={t("addSubmit")}
      pending={change.isPending}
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
      <SelectField
        label={tc("role")}
        hint={t("roleHint")}
        value={role}
        onChange={setRole}
        options={[
          { value: "admin", label: tc("admin") },
          { value: "superadmin", label: tc("superadmin") },
        ]}
      />
      <LocaleField value={locale} onChange={setLocale} />
    </FormDialog>
  );
}

function AdminActions({ admin }: { admin: AdminRow }) {
  const t = useT(messages);
  const tc = useT(common);
  const errorMessage = useErrorMessage();
  const change = useChangeAdmins();
  const [removing, setRemoving] = useState(false);
  const name = admin.name || admin.email;
  const next = admin.role === "superadmin" ? "admin" : "superadmin";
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
          <DropdownMenuItem
            onSelect={() =>
              change.mutate({ type: "role", id: admin.id, role: next }, report(t("roleChanged")))
            }
          >
            {t(next === "superadmin" ? "makeSuperadmin" : "makeAdmin")}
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
        description={t("removeText")}
        confirmLabel={t("remove")}
        destructive
        onConfirm={() => change.mutateAsync({ type: "remove", id: admin.id }, report(t("removed", { name })))}
      />
    </>
  );
}

export function AdminsPage() {
  const t = useT(messages);
  const tc = useT(common);
  const me = useMe();
  const admins = useQuery(adminsQuery);
  const [adding, setAdding] = useState(false);
  const columns: Column<AdminRow>[] = [
    {
      key: "name",
      header: tc("name"),
      narrow: "title",
      cell: (row) => (
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 font-medium wrap-break-word">
            {row.name || row.email}
            {row.id === me.id ? <Badge variant="secondary">{t("you")}</Badge> : null}
          </p>
          {row.name ? <p className="text-muted-foreground text-xs break-all">{row.email}</p> : null}
        </div>
      ),
    },
    { key: "role", header: tc("role"), cell: (row) => tc(row.role) },
    {
      key: "passkeys",
      header: t("passkeys"),
      cell: (row) =>
        row.passkeys > 0 ? row.passkeys : <StatusBadge tone="warn">{t("noPasskey")}</StatusBadge>,
    },
    {
      key: "lastSignIn",
      header: t("lastSignIn"),
      cell: (row) =>
        row.lastSignInAt ? (
          <Moment iso={row.lastSignInAt} />
        ) : (
          <span className="text-muted-foreground">{tc("never")}</span>
        ),
    },
    {
      key: "actions",
      header: tc("actions"),
      narrow: "actions",
      cell: (row) => <AdminActions admin={row} />,
    },
  ];
  return (
    <Page className="max-w-5xl">
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          <Button onClick={() => setAdding(true)}>
            <UserPlus aria-hidden />
            {t("add")}
          </Button>
        }
      />
      <Loaded query={admins}>
        {(list) => (
          <Card className="overflow-hidden py-0">
            <DataTable label={t("title")} columns={columns} rows={list.admins} rowKey={(row) => row.id} />
          </Card>
        )}
      </Loaded>
      {adding ? <AddDialog onClose={() => setAdding(false)} /> : null}
    </Page>
  );
}
