import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Link, useBlocker, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Check, CircleCheck, CloudOff, Eye, Users } from "lucide-react";
import {
  DIMENSION_GROUPS,
  DIMENSION_LABELS,
  DIMENSION_QUESTIONS,
  GROUP_LABELS,
  type Dimension,
} from "@membership/shared/dimensions";
import type { Questionnaire, RoundSummary } from "@membership/shared/api/member";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@meldgrove/ui/alert-dialog";
import { Button } from "@meldgrove/ui/button";
import { Card, CardContent } from "@meldgrove/ui/card";
import { FieldError } from "@meldgrove/ui/field";
import { Spinner } from "@meldgrove/ui/spinner";
import { EmptyState } from "@meldgrove/ui/states";
import { cn } from "@meldgrove/ui/utils";
import { ApiError } from "@membership/client/api";
import { useErrorMessage } from "@membership/client/errors";
import { useLocale, useLocalized, useT } from "@membership/client/i18n";
import { useMay } from "@/app/me";
import { AppPage } from "@/app/page";
import { QueryView, Section, TextLink } from "@/components/parts";
import { AnswerText } from "@/components/scores";
import { common } from "@/lib/common";
import { AnswerQueue, type Answers, type QueueState } from "./answer-queue";
import { questionnaireQuery, roundsQuery, saveAnswer, useSubmit, type LoadedQuestionnaire } from "./api";
import { messages } from "./messages";
import { RoundProgress } from "./check-page";
import { questionnaireRoute } from "./routes";
import { StatementField } from "./statement-field";
import { missingIn, neighbors, resumeAt, stepsOf, type Place, type Step } from "./steps";

/** Long enough for a normal request, short enough that leaving never feels stuck. */
const LEAVE_WAIT_MS = 1_500;

const groupOf = (dimension: Dimension) =>
  DIMENSION_GROUPS.find((group) => (group.dimensions as readonly Dimension[]).includes(dimension))!.key;

function CheckPageFrame(props: { round: RoundSummary; children: ReactNode }) {
  const t = useT(messages);
  return (
    <AppPage
      narrow
      title={t("round", { number: props.round.number })}
      heading={
        <span className="text-muted-foreground text-base font-medium tracking-normal">
          {t("round", { number: props.round.number })}
        </span>
      }
      parents={[{ label: t("title"), href: "/check" }]}
    >
      {props.children}
    </AppPage>
  );
}

function useAnswers(questionnaire: LoadedQuestionnaire) {
  const roundId = questionnaire.round.id;
  const client = useQueryClient();
  const [queue] = useState(
    () => new AnswerQueue((statementId, value) => saveAnswer(roundId, statementId, value)),
  );
  const state = useSyncExternalStore(queue.subscribe, queue.getState);
  useEffect(() => {
    window.addEventListener("online", queue.sendAll);
    return () => {
      window.removeEventListener("online", queue.sendAll);
      queue.pause();
      // The next visit starts from what the server has.
      void client.invalidateQueries({
        predicate: ({ queryKey }) => ["rounds", "home"].includes(queryKey[0] as string),
      });
    };
  }, [queue, client]);
  // Refused because the round is over: load it again to show that.
  const code = state.refused instanceof ApiError ? state.refused.code : null;
  useEffect(() => {
    if (code) void client.invalidateQueries({ queryKey: questionnaireQuery(roundId).queryKey });
  }, [code, client, roundId]);
  return { queue, state, answers: queue.answersFor(questionnaire) };
}

/** The seven areas as a progress bar whose parts are links. */
function StepBar(props: { steps: Step[]; place: Place; answers: Answers }) {
  const t = useT(messages);
  const locale = useLocale();
  return (
    <nav aria-label={t("steps")}>
      <ol className="flex gap-1.5">
        {props.steps.map((step) => {
          const of = step.statements.length;
          const done = of - missingIn(step, props.answers).length;
          const current = step.dimension === props.place;
          const name = DIMENSION_LABELS[step.dimension][locale];
          return (
            <li key={step.dimension} className="min-w-0 flex-1">
              <Link
                to="."
                search={{ step: step.dimension }}
                resetScroll={false}
                aria-current={current ? "step" : undefined}
                aria-label={t("stepState", { name, done, of })}
                title={name}
                className="group focus-visible:ring-ring/50 block rounded-md py-2 outline-none focus-visible:ring-[3px]"
              >
                <span className="bg-muted block h-1.5 overflow-hidden rounded-full">
                  <span
                    className="block h-full rounded-full bg-(--series-now) transition-[width]"
                    style={{ width: `${(done / of) * 100}%` }}
                  />
                </span>
                <span
                  className={cn(
                    "mt-1.5 hidden truncate text-xs sm:block",
                    current ? "font-medium" : "text-muted-foreground group-hover:text-foreground",
                  )}
                >
                  {name}
                </span>
                <span
                  className={cn(
                    "mx-auto mt-1.5 size-1 rounded-full sm:hidden",
                    current && "bg-foreground block",
                  )}
                />
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function SaveState({ state, onRetry }: { state: QueueState; onRetry: () => void }) {
  const t = useT(messages);
  const message = useErrorMessage();
  const touched = Object.keys(state.chosen).length > 0;
  if (state.refused) return <FieldError>{message(state.refused)}</FieldError>;
  if (state.retrying)
    return (
      <div role="alert" className="flex items-start gap-2 text-sm">
        <CloudOff className="mt-0.5 size-4 shrink-0" aria-hidden />
        <p>
          {t("retrying")}{" "}
          <button
            type="button"
            className="focus-visible:ring-ring/50 rounded-sm underline underline-offset-4 outline-none focus-visible:ring-[3px]"
            onClick={onRetry}
          >
            {t("retryNow")}
          </button>
        </p>
      </div>
    );
  return (
    <p role="status" className="text-muted-foreground flex min-h-5 items-center gap-1.5 text-sm">
      {!touched ? null : state.unsaved > 0 ? (
        t("saving")
      ) : (
        <>
          <Check className="size-4" aria-hidden />
          {t("saved")}
        </>
      )}
    </p>
  );
}

/** Asks before leaving while answers are not saved; usually they are within a moment. */
function LeaveGuard({ queue, unsaved }: { queue: AnswerQueue; unsaved: number }) {
  const t = useT(messages);
  const blocker = useBlocker({
    shouldBlockFn: async ({ current, next }) =>
      current.pathname !== next.pathname && !(await queue.settled(LEAVE_WAIT_MS)),
    enableBeforeUnload: () => unsaved > 0,
    withResolver: true,
  });
  return (
    <AlertDialog open={blocker.status === "blocked"} onOpenChange={(open) => !open && blocker.reset?.()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("leaveTitle")}</AlertDialogTitle>
          <AlertDialogDescription>{t("leaveText")}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => blocker.proceed?.()}>{t("leave")}</AlertDialogCancel>
          <AlertDialogAction onClick={() => blocker.reset?.()}>{t("stay")}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** The heading of a step. It gets the focus when the step changes. */
function StepHeading({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <h2
      id="step"
      tabIndex={-1}
      className={cn("text-2xl font-semibold tracking-tight outline-none", className)}
    >
      {children}
    </h2>
  );
}

function Intro(props: { steps: Step[]; onNext: () => void }) {
  const t = useT(messages);
  const people = useQuery(roundsQuery).data?.people ?? 1;
  const count = props.steps.reduce((sum, step) => sum + step.statements.length, 0);
  return (
    <div className="grid gap-8">
      <div className="grid gap-4">
        <StepHeading className="text-3xl">{t("introTitle")}</StepHeading>
        <p className="max-w-prose text-pretty">{t("introText", { count })}</p>
        <ul className="text-muted-foreground max-w-prose list-disc space-y-1.5 pl-5 text-sm text-pretty">
          <li>{t("introHow1", { areas: props.steps.length })}</li>
          <li>{t("introHow2")}</li>
          <li>{t("introHow3")}</li>
        </ul>
        {people > 1 ? (
          <p className="flex items-center gap-2 text-sm font-medium">
            <Users className="size-4 shrink-0" aria-hidden />
            {t("together")}
          </p>
        ) : null}
      </div>
      <Card>
        <CardContent className="flex gap-4">
          <Eye className="size-6 shrink-0 text-(--series-now)" aria-hidden />
          <div className="space-y-3">
            <h3 className="leading-6 font-semibold">{t("privacyTitle")}</h3>
            <ul className="max-w-prose space-y-2 text-sm text-pretty">
              <li>{t("privacy1")}</li>
              <li>{t("privacy2")}</li>
              <li>{t("privacy3")}</li>
            </ul>
          </div>
        </CardContent>
      </Card>
      <Button size="lg" className="w-full sm:w-fit" onClick={props.onNext}>
        {t("begin")}
        <ArrowRight />
      </Button>
    </div>
  );
}

function DimensionStep(props: {
  step: Step;
  number: number;
  of: number;
  answers: Answers;
  onAnswer: AnswerQueue["choose"];
}) {
  const t = useT(messages);
  const locale = useLocale();
  const { dimension, statements } = props.step;
  return (
    <>
      <div className="grid gap-2">
        <p className="text-muted-foreground text-sm">
          {t("stepOf", { number: props.number, of: props.of })} · {GROUP_LABELS[groupOf(dimension)][locale]}
        </p>
        <StepHeading>{DIMENSION_LABELS[dimension][locale]}</StepHeading>
        <p className="text-muted-foreground max-w-prose text-pretty">
          {DIMENSION_QUESTIONS[dimension][locale]}
        </p>
      </div>
      <Card>
        <CardContent className="divide-y">
          {statements.map((statement) => (
            <div key={statement.id} className="py-7 first:pt-0 last:pb-0">
              <StatementField
                statement={statement}
                answer={props.answers[statement.id]}
                onAnswer={(value) => props.onAnswer(statement.id, value)}
              />
            </div>
          ))}
        </CardContent>
      </Card>
    </>
  );
}

function Review(props: { roundId: string; steps: Step[]; answers: Answers; queue: AnswerQueue }) {
  const t = useT(messages);
  const locale = useLocale();
  const localized = useLocalized();
  const message = useErrorMessage();
  const submit = useSubmit(props.roundId);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const missing = props.steps.reduce((sum, step) => sum + missingIn(step, props.answers).length, 0);

  const send = async () => {
    setPending(true);
    setError(null);
    // The last answers may still be on their way.
    if (!(await props.queue.settled(10_000))) setError(t("retrying"));
    else await submit.mutateAsync().catch((cause: unknown) => setError(message(cause)));
    setPending(false);
  };

  return (
    <>
      <div className="grid gap-2">
        <StepHeading>{missing > 0 ? t("reviewMissing", { count: missing }) : t("reviewReady")}</StepHeading>
        <p className="text-muted-foreground max-w-prose text-pretty">
          {t(missing > 0 ? "reviewMissingText" : "reviewReadyText")}
        </p>
      </div>
      <Card className="py-2">
        <CardContent>
          <ul className="divide-y">
            {props.steps.map((step) => {
              const open = missingIn(step, props.answers);
              return (
                <li key={step.dimension} className="py-3.5 text-sm">
                  <div className="flex items-center justify-between gap-4">
                    <TextLink to="." search={{ step: step.dimension }} className="font-medium">
                      {DIMENSION_LABELS[step.dimension][locale]}
                    </TextLink>
                    {open.length > 0 ? (
                      <span className="font-medium">{t("missingCount", { count: open.length })}</span>
                    ) : (
                      <span className="text-muted-foreground flex items-center gap-1.5">
                        <Check className="size-4" aria-hidden />
                        {t("complete")}
                      </span>
                    )}
                  </div>
                  {open.length > 0 ? (
                    <ul className="text-muted-foreground mt-2 space-y-1.5">
                      {open.map((statement) => (
                        <li key={statement.id}>
                          <TextLink
                            to="."
                            search={{ step: step.dimension }}
                            hash={statement.id}
                            className="underline decoration-dotted"
                          >
                            {localized(statement.text)}
                          </TextLink>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>
      <div className="grid gap-3">
        <Button
          size="lg"
          className="w-full sm:w-fit"
          disabled={missing > 0 || pending}
          onClick={() => void send()}
        >
          {pending ? <Spinner /> : null}
          {t("submit")}
        </Button>
        <FieldError>{error}</FieldError>
      </div>
    </>
  );
}

function QuestionnaireForm({ questionnaire }: { questionnaire: LoadedQuestionnaire }) {
  const t = useT(messages);
  const tc = useT(common);
  const { queue, state, answers } = useAnswers(questionnaire);
  const steps = stepsOf(questionnaire.statements);
  const search = questionnaireRoute.useSearch();
  const navigate = useNavigate();
  const [firstPlace] = useState(() => resumeAt(steps, answers));
  const wanted = search.step ?? firstPlace;
  const index = steps.findIndex((step) => step.dimension === wanted);
  const place: Place = index >= 0 || wanted === "review" ? wanted : "intro";
  const step = steps[index];
  const { previous, next } = neighbors(steps, place);
  const go = (to: Place) => void navigate({ to: ".", search: { step: to } });

  // A new step: start reading at its heading, or at the statement a link points to.
  const shown = useRef(place);
  useEffect(() => {
    if (shown.current === place) return;
    shown.current = place;
    const target = document.getElementById(window.location.hash.slice(1)) ?? document.getElementById("step");
    target?.focus({ preventScroll: true });
    if (target?.id === "step") window.scrollTo({ top: 0 });
    else target?.scrollIntoView({ block: "center" });
  }, [place]);

  return (
    <CheckPageFrame round={questionnaire.round}>
      <LeaveGuard queue={queue} unsaved={state.unsaved} />
      {place === "intro" ? (
        <Intro steps={steps} onNext={() => next && go(next)} />
      ) : (
        <>
          <StepBar steps={steps} place={place} answers={answers} />
          {step ? (
            <DimensionStep
              key={step.dimension}
              step={step}
              number={index + 1}
              of={steps.length}
              answers={answers}
              onAnswer={(id, value) => queue.choose(id, value)}
            />
          ) : (
            <Review roundId={questionnaire.round.id} steps={steps} answers={answers} queue={queue} />
          )}
          <div className="grid gap-4 border-t pt-4 sm:grid-cols-[1fr_auto_1fr] sm:items-center">
            <div className="order-1 sm:order-2">
              <SaveState state={state} onRetry={queue.sendAll} />
            </div>
            <div className="order-2 contents">
              <Button
                variant="outline"
                size="lg"
                className="order-3 w-full sm:order-1 sm:w-fit"
                onClick={() => previous && go(previous)}
              >
                <ArrowLeft />
                {tc("back")}
              </Button>
              {next ? (
                <Button
                  size="lg"
                  className="order-2 w-full sm:order-3 sm:w-fit sm:justify-self-end"
                  onClick={() => go(next)}
                >
                  {t(next === "review" ? "toReview" : "next")}
                  <ArrowRight />
                </Button>
              ) : null}
            </div>
          </div>
        </>
      )}
    </CheckPageFrame>
  );
}

/** After sending: the round is closed. */
function Finished({ questionnaire }: { questionnaire: Questionnaire }) {
  const t = useT(messages);
  const focusHeading = useCallback((element: HTMLDivElement | null) => {
    element?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, []);
  return (
    <CheckPageFrame round={questionnaire.round}>
      <div ref={focusHeading} tabIndex={-1} className="outline-none">
        <EmptyState
          icon={<CircleCheck className="text-(--series-now)" />}
          title={t("closedTitle")}
          description={t("closedText")}
          action={
            <Button asChild>
              <Link to="/results">{t("toResults")}</Link>
            </Button>
          }
        />
      </div>
    </CheckPageFrame>
  );
}

/** The answers so far, for everyone who cannot change them. */
function AnswerView({ questionnaire }: { questionnaire: Questionnaire }) {
  const t = useT(messages);
  const locale = useLocale();
  const localized = useLocalized();
  const may = useMay();
  return (
    <CheckPageFrame round={questionnaire.round}>
      <div className="grid gap-2">
        <StepHeading>{t("answers")}</StepHeading>
        <p className="text-muted-foreground max-w-prose text-pretty">
          {t(may.change ? "readOnly" : "pausedOpen")}
        </p>
      </div>
      <RoundProgress round={questionnaire.round} />
      {stepsOf(questionnaire.statements).map(({ dimension, statements }) => (
        <Section key={dimension} title={DIMENSION_LABELS[dimension][locale]}>
          <ul className="divide-y">
            {statements.map(({ id, text }) => (
              <li key={id} className="grid gap-1.5 py-4 text-sm first:pt-0 last:pb-0">
                <p className="max-w-prose text-pretty">{localized(text)}</p>
                <AnswerText answer={questionnaire.answers[id]} />
              </li>
            ))}
          </ul>
        </Section>
      ))}
    </CheckPageFrame>
  );
}

function QuestionnaireView({ questionnaire }: { questionnaire: LoadedQuestionnaire }) {
  const may = useMay();
  if (questionnaire.round.status === "closed") return <Finished questionnaire={questionnaire} />;
  return may.lead ? (
    <QuestionnaireForm questionnaire={questionnaire} />
  ) : (
    <AnswerView questionnaire={questionnaire} />
  );
}

export function QuestionnairePage() {
  const { roundId } = questionnaireRoute.useParams();
  const query = useQuery(questionnaireQuery(roundId));
  return (
    <QueryView query={query}>
      {(questionnaire) => <QuestionnaireView key={roundId} questionnaire={questionnaire} />}
    </QueryView>
  );
}
