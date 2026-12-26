import { useState, type ReactNode } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@meldgrove/ui/dialog";
import { FieldError } from "@meldgrove/ui/field";
import { useErrorMessage } from "@membership/client/errors";
import { ApiError } from "@membership/client/api";
import { ConfirmIdentity } from "@/components/confirm-identity";
import { AuthFailure } from "@/lib/auth-client";

/** The confirmation has expired, or an attempt that failed has used it up. */
const needsConfirmation = (error: unknown) =>
  (error instanceof AuthFailure && error.cause.code === "CONFIRMATION_REQUIRED") ||
  (error instanceof ApiError && error.code === "confirmation_required");

/**
 * A dialog that first asks the person to confirm that it is them. `children`
 * gets a function that takes an error of the change: it asks again and returns
 * true when the confirmation is missing.
 */
export function ConfirmedDialog(props: {
  title: string;
  description: string;
  /** False while the dialog shows something that must not get lost by a click next to it. */
  closeOutside?: boolean;
  onClose: () => void;
  children: (askAgain: (error: unknown) => boolean) => ReactNode;
}) {
  const message = useErrorMessage();
  const [confirmed, setConfirmed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const askAgain = (error: unknown) => {
    if (!needsConfirmation(error)) return false;
    setNotice(message(new ApiError(403, "confirmation_required", "")));
    setConfirmed(false);
    return true;
  };
  const keep = (event: Event) => {
    if (props.closeOutside === false) event.preventDefault();
  };
  return (
    <Dialog open onOpenChange={(open) => !open && props.onClose()}>
      <DialogContent
        className="max-h-[calc(100svh-2rem)] overflow-y-auto"
        onInteractOutside={keep}
        onEscapeKeyDown={keep}
      >
        <DialogHeader className="text-left">
          <DialogTitle className="leading-snug break-words">{props.title}</DialogTitle>
          <DialogDescription>{props.description}</DialogDescription>
        </DialogHeader>
        {confirmed ? (
          props.children(askAgain)
        ) : (
          <>
            <FieldError>{notice}</FieldError>
            <ConfirmIdentity onConfirmed={() => setConfirmed(true)} />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
