import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { settingsSchema, type Settings } from "@membership/shared/api/admin";
import { defineMessages, useT } from "@membership/client/i18n";
import { Button } from "@meldgrove/ui/button";
import { Page, PageHeader } from "@meldgrove/ui/page";
import { Spinner } from "@meldgrove/ui/spinner";
import { FormError, TextField } from "@/components/form-fields";
import { Loaded } from "@/components/load-error";
import { Section } from "@/components/section";
import { useFormErrors } from "@/lib/form";
import { common } from "@/lib/texts";
import { settingsQuery, useSaveSettings } from "./api";

const messages = defineMessages({
  de: {
    title: "Runden",
    description: "Der Rhythmus, in dem Organisationen den Fragebogen beantworten.",
    schedule: "Zeitplan",
    scheduleText: "Gilt für alle Organisationen, ab der nächsten Runde. Laufende Runden behalten ihr Ende.",
    every: "Abstand in Monaten",
    everyHint: "Von Beginn zu Beginn. Danach startet die nächste Runde von selbst.",
    days: "Tage zum Antworten",
    daysHint: "Haben vorher alle geantwortet, endet die Runde früher.",
  },
  en: {
    title: "Rounds",
    description: "The rhythm in which organizations answer the questionnaire.",
    schedule: "Schedule",
    scheduleText: "Applies to every organization, from the next round on. Running rounds keep their end.",
    every: "Months between rounds",
    everyHint: "From start to start. After that, the next round opens by itself.",
    days: "Days to answer",
    daysHint: "The round ends earlier once everyone has answered.",
  },
});

function SettingsForm({ settings }: { settings: Settings }) {
  const t = useT(messages);
  const tc = useT(common);
  const save = useSaveSettings();
  const errors = useFormErrors();
  const [form, setForm] = useState({
    roundEveryMonths: String(settings.roundEveryMonths),
    roundDays: String(settings.roundDays),
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (save.isPending) return;
    const input = errors.check(settingsSchema, {
      roundEveryMonths: Number(form.roundEveryMonths),
      roundDays: Number(form.roundDays),
    });
    if (!input) return;
    save.mutate(input, {
      onSuccess: () => toast.success(tc("saved")),
      onError: (error) => errors.fail(error),
    });
  };
  return (
    <form noValidate onSubmit={submit} className="grid gap-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField
          label={t("every")}
          hint={t("everyHint")}
          type="number"
          min={1}
          max={12}
          inputMode="numeric"
          value={form.roundEveryMonths}
          error={errors.fields.roundEveryMonths}
          onChange={(event) => setForm({ ...form, roundEveryMonths: event.target.value })}
        />
        <TextField
          label={t("days")}
          hint={t("daysHint")}
          type="number"
          min={3}
          max={60}
          inputMode="numeric"
          value={form.roundDays}
          error={errors.fields.roundDays}
          onChange={(event) => setForm({ ...form, roundDays: event.target.value })}
        />
      </div>
      <FormError message={errors.form} />
      <div>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? <Spinner /> : null}
          {tc("save")}
        </Button>
      </div>
    </form>
  );
}

export function RoundSettingsPage() {
  const t = useT(messages);
  const settings = useQuery(settingsQuery);
  return (
    <Page className="max-w-3xl">
      <PageHeader title={t("title")} description={t("description")} />
      <Section title={t("schedule")} description={t("scheduleText")}>
        <Loaded query={settings}>{(data) => <SettingsForm settings={data} />}</Loaded>
      </Section>
    </Page>
  );
}
