import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Download, TriangleAlert } from "lucide-react";
import { needsBackupCode } from "@membership/shared/api/member";
import { Button } from "@meldgrove/ui/button";
import { CopyButton } from "@meldgrove/ui/copy-button";
import { DialogFooter } from "@meldgrove/ui/dialog";
import { LoadingState } from "@meldgrove/ui/states";
import { useErrorMessage } from "@membership/client/errors";
import { useT } from "@membership/client/i18n";
import { meQuery, useConfig, useMe } from "@/app/me";
import { Notice, Section } from "@/components/parts";
import { createBackupCodes } from "./api";
import { ConfirmedDialog } from "./confirmed-dialog";
import { messages } from "./messages";

/** Creates the codes as soon as the person has confirmed, and shows them this one time. */
function NewCodes(props: {
  codes: string[] | null;
  onCodes: (codes: string[]) => void;
  askAgain: (error: unknown) => boolean;
  onClose: () => void;
}) {
  const { codes, onCodes, askAgain } = props;
  const t = useT(messages);
  const message = useErrorMessage();
  const client = useQueryClient();
  const { appName } = useConfig();
  const me = useMe();
  const [error, setError] = useState<string | null>(null);

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    createBackupCodes()
      .then((created) => {
        onCodes(created.codes);
        void client.invalidateQueries({ queryKey: meQuery.queryKey });
      })
      .catch((cause: unknown) => {
        if (!askAgain(cause)) setError(message(cause));
      });
  }, [onCodes, askAgain, message, client]);

  if (error) return <p className="text-destructive text-sm">{error}</p>;
  if (!codes) return <LoadingState />;

  const text = `${t("backupFile", { app: appName, email: me.email })}\n\n${codes.join("\n")}\n`;
  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "backup-codes.txt";
    link.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="grid gap-4">
      <p className="text-sm">{t("backupSave")}</p>
      <ul className="bg-muted/50 grid gap-x-6 gap-y-1 rounded-lg border p-4 font-mono text-sm sm:grid-cols-2">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <CopyButton text={codes.join("\n")} label={t("backupCopy")} />
        <Button variant="outline" size="sm" onClick={download}>
          <Download />
          {t("backupDownload")}
        </Button>
      </div>
      <DialogFooter>
        <Button onClick={props.onClose}>{t("backupDone")}</Button>
      </DialogFooter>
    </div>
  );
}

/** For admins with a passkey: everyone else gets back in with a code by email alone. */
export function BackupCodesSection() {
  const t = useT(messages);
  const me = useMe();
  const [open, setOpen] = useState(false);
  const [codes, setCodes] = useState<string[] | null>(null);
  if (!needsBackupCode(me)) return null;
  const close = () => {
    setOpen(false);
    setCodes(null);
  };
  return (
    <Section title={t("backup")} description={t("backupText")}>
      <div className="grid gap-4">
        {me.backupCodes === 0 ? (
          <Notice icon={<TriangleAlert />} title={t("backupNone")}>
            <p>{t("backupNoneText")}</p>
          </Notice>
        ) : (
          <p className="text-sm">{t("backupLeft", { count: me.backupCodes })}</p>
        )}
        <Button variant="outline" className="w-fit" onClick={() => setOpen(true)}>
          {t(me.backupCodes === 0 ? "backupCreate" : "backupReplace")}
        </Button>
      </div>
      {open ? (
        <ConfirmedDialog
          title={t(codes ? "backupReady" : me.backupCodes === 0 ? "backupCreate" : "backupReplace")}
          description={t(
            codes ? "backupOnce" : me.backupCodes === 0 ? "backupCreateText" : "backupReplaceText",
          )}
          closeOutside={!codes}
          onClose={close}
        >
          {(askAgain) => <NewCodes codes={codes} onCodes={setCodes} askAgain={askAgain} onClose={close} />}
        </ConfirmedDialog>
      ) : null}
    </Section>
  );
}
