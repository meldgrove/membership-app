import type { ReactNode } from "react";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@meldgrove/ui/card";
import { cn } from "@meldgrove/ui/utils";

/** A titled part of a page. `flush`: lists and tables that reach the card's edges. */
export function Section(props: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  flush?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <Card className={cn("gap-4 py-5", props.flush && "overflow-hidden pb-0", props.className)}>
      <CardHeader className={cn("gap-1 px-4", props.flush && "border-b pb-4!")}>
        <CardTitle className="leading-6">
          <h2>{props.title}</h2>
        </CardTitle>
        {props.description ? <CardDescription>{props.description}</CardDescription> : null}
        {props.action ? <CardAction className="-my-1">{props.action}</CardAction> : null}
      </CardHeader>
      {props.children ? (
        <CardContent className={props.flush ? "-mt-4 px-0" : "px-4"}>{props.children}</CardContent>
      ) : null}
    </Card>
  );
}

/** What a part without entries says. */
export function SectionEmpty(props: { title: string; children?: ReactNode }) {
  return (
    <div className="px-4 py-8 text-center text-sm">
      <p className="font-medium">{props.title}</p>
      {props.children ? <p className="text-muted-foreground mt-1">{props.children}</p> : null}
    </div>
  );
}
