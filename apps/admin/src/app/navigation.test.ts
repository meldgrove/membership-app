import { expect, it } from "vitest";
import { crumbsFor } from "./navigation";

it("knows where a page sits", () => {
  expect(crumbsFor("/")).toEqual([{ key: "overview" }]);
  expect(crumbsFor("/organizations/1")).toEqual([
    { key: "organizations", href: "/organizations" },
    { record: "1" },
  ]);
  expect(crumbsFor("/support/1")).toEqual([{ key: "inbox", href: "/inbox" }, { record: "1" }]);
  expect(crumbsFor("/content/experiments/new")).toEqual([
    { key: "experiments", href: "/content/experiments" },
    { key: "newExperiment" },
  ]);
  expect(crumbsFor("/settings/integrations")).toEqual([{ key: "integrations" }]);
  expect(crumbsFor("/nowhere")).toEqual([]);
});
