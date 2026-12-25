import type { FormEvent, ReactNode } from "react";
import { useT } from "@membership/client/i18n";
import { Button } from "@meldgrove/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@meldgrove/ui/dialog";
import { Spinner } from "@meldgrove/ui/spinner";
import { cn } from "@meldgrove/ui/utils";
import { common } from "@/lib/texts";
import { FormError } from "./form-fields";

/** A form in a dialog. Mount it only while it is open, so it starts fresh each time. */
export function FormDialog(props: {
  title: string;
  description?: ReactNode;
  submitLabel: string;
  pending: boolean;
  error?: string;
  wide?: boolean;
  onSubmit: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const t = useT(common);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    // A dialog's form sits inside the page's React tree: keep the event from other forms.
    event.stopPropagation();
    if (!props.pending) props.onSubmit();
  };
  return (
    <Dialog open onOpenChange={(open) => !open && props.onClose()}>
      <DialogContent
        className={cn("max-h-[calc(100dvh-2rem)] overflow-y-auto", props.wide && "sm:max-w-3xl")}
        {...(props.description ? {} : { "aria-describedby": undefined })}
        // A click beside the dialog must not throw away what was typed.
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader className="text-left">
          <DialogTitle className="leading-snug">{props.title}</DialogTitle>
          {props.description ? <DialogDescription>{props.description}</DialogDescription> : null}
        </DialogHeader>
        <form noValidate onSubmit={submit} className="grid gap-5">
          {props.children}
          <FormError message={props.error} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={props.onClose}>
              {t("cancel")}
            </Button>
            <Button type="submit" disabled={props.pending}>
              {props.pending ? <Spinner /> : null}
              {props.submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
