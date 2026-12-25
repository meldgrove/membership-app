import { Hono } from "hono";
import { z } from "zod";
import { dimensionSchema, idSchema, localeSchema } from "@membership/shared/api/common";
import { focusSchema, type DimensionDetail, type Results } from "@membership/shared/api/member";
import { getDb } from "../../db/client";
import type { MemberEnv } from "../../http/env";
import { notFound } from "../../http/errors";
import { jsonBody, queryOf, requireLead, requireMember, type Member } from "../../http/middleware";
import { changeFocus, closedRounds, dimensionDetail, resultsFor } from "../../services/results";
import { resultsCsv } from "../../services/results-csv";
import { reportData } from "../../services/report-data";
import { reportPdf } from "../../services/report";

const router = new Hono<MemberEnv>();
const localeQuery = z.object({ locale: localeSchema.optional() });
const scopeOf = (person: Member) => ({ id: person.id, organizationId: person.organization.id });

router.get("/results", async (c) =>
  c.json((await resultsFor(getDb(), scopeOf(requireMember(c)))) satisfies Results),
);

router.put("/results/focus", async (c) => {
  const lead = requireLead(c);
  const { dimensions } = await jsonBody(c, focusSchema);
  await getDb().transaction((tx) => changeFocus(tx, lead, dimensions));
  return c.json((await resultsFor(getDb(), scopeOf(lead))) satisfies Results);
});

router.get("/results/dimensions/:dimension", async (c) => {
  const person = requireMember(c);
  const dimension = dimensionSchema.safeParse(c.req.param("dimension"));
  if (!dimension.success) throw notFound();
  const { round } = queryOf(c, z.object({ round: idSchema.optional() }));
  const detail = await dimensionDetail(getDb(), scopeOf(person), dimension.data, round);
  return c.json(detail satisfies DimensionDetail);
});

/** A file to save, with a name every browser and system can keep. */
const attachment = (organization: string, name: string) => {
  const safe = organization
    .replace(/ß/g, "ss")
    .replace(/[äöüÄÖÜ]/g, (letter) => `${letter}e`)
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[^A-Za-z0-9]+/g, " ")
    .trim()
    .replace(/ /g, "-")
    .slice(0, 60);
  return { "content-disposition": `attachment; filename="${safe ? `${safe}-` : ""}${name}"` };
};

router.get("/results/report.pdf", async (c) => {
  const { organization, ...person } = requireMember(c);
  const locale = queryOf(c, localeQuery).locale ?? person.locale;
  const data = await reportData(getDb(), organization);
  if (!data) throw notFound("There are no results yet");
  const name = `${locale === "de" ? "KI-Bericht-Runde" : "AI-report-round"}-${data.round.number}.pdf`;
  return c.body(new Uint8Array(await reportPdf(data, locale)), 200, {
    ...attachment(organization.name, name),
    "content-type": "application/pdf",
  });
});

router.get("/results/export.csv", async (c) => {
  const { organization, ...person } = requireMember(c);
  const locale = queryOf(c, localeQuery).locale ?? person.locale;
  const rounds = await closedRounds(getDb(), organization.id);
  return c.body(resultsCsv(organization.name, rounds, locale), 200, {
    ...attachment(organization.name, locale === "de" ? "KI-Ergebnisse.csv" : "AI-results.csv"),
    "content-type": "text/csv; charset=utf-8",
  });
});

export default router;
