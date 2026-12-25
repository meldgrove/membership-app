import type { FormEvent, ReactNode } from "react";
import { Button } from "@meldgrove/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@meldgrove/ui/dialog";
import { FieldError } from "@meldgrove/ui/field";
import { Spinner } from "@meldgrove/ui/spinner";
import { useT } from "@membership/client/i18n";
import { common } from "@/lib/common";

/** A form in a dialog: the fields, one button that says what happens, and the way out. */
export function FormDialog(props: {
  title: string;
  description: string;
  submitLabel: string;
  destructive?: boolean;
  pending: boolean;
  /** An error that belongs to no field. */
  error?: string | null;
  onSubmit: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const tc = useT(common);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    props.onSubmit();
  };
  return (
    <Dialog open onOpenChange={(open) => !open && props.onClose()}>
      <DialogContent className="max-h-[calc(100svh-2rem)] overflow-y-auto">
        <DialogHeader className="text-left">
          <DialogTitle className="leading-snug">{props.title}</DialogTitle>
          <DialogDescription>{props.description}</DialogDescription>
        </DialogHeader>
        <form noValidate onSubmit={submit} className="grid min-w-0 gap-6">
          {props.children}
          <FieldError>{props.error}</FieldError>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={props.onClose}>
              {tc("cancel")}
            </Button>
            <Button
              type="submit"
              variant={props.destructive ? "destructive" : "default"}
              disabled={props.pending}
            >
              {props.pending ? <Spinner /> : null}
              {props.submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
