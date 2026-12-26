import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ApiError } from "@membership/client/api";
import type { Answer } from "@membership/shared/scoring";
import { AnswerQueue, beginAnswerRead } from "./answer-queue";

type Call = { id: string; value: Answer; resolve: () => void; reject: (error: unknown) => void };

function setup() {
  const calls: Call[] = [];
  const queue = new AnswerQueue(
    (id, value) => new Promise<void>((resolve, reject) => calls.push({ id, value, resolve, reject })),
  );
  return { calls, queue, sent: () => calls.map(({ id, value }) => [id, value]) };
}
const flush = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it("shows a choice at once and counts it as unsaved until the server confirms", async () => {
  const { calls, queue } = setup();
  queue.choose("a", 4);
  expect(queue.getState()).toMatchObject({ chosen: { a: 4 }, unsaved: 1 });
  calls[0]!.resolve();
  await flush();
  expect(queue.getState()).toMatchObject({ chosen: { a: 4 }, unsaved: 0 });
});

it("keeps local edits over older reads but accepts later changes from another lead", async () => {
  const { calls, queue } = setup();
  queue.choose("a", 2);
  queue.choose("b", null);
  const earlier = { read: beginAnswerRead(), answers: { a: 1, b: 3 } };
  expect(queue.answersFor(earlier)).toEqual({ a: 2, b: null });
  calls[0]!.resolve();
  await flush();
  expect(queue.answersFor(earlier)).toEqual({ a: 2, b: null });

  const later = { read: beginAnswerRead(), answers: { a: 5, b: 3 } };
  expect(queue.answersFor(later)).toEqual({ a: 5, b: null });
  queue.choose("a", "not_applicable");
  expect(queue.answersFor(later)).toEqual({ a: "not_applicable", b: null });
});

it("sends one request per statement at a time, and the last choice wins", async () => {
  const { calls, queue, sent } = setup();
  queue.choose("a", 1);
  queue.choose("a", 2);
  queue.choose("b", 5);
  queue.choose("a", null);
  expect(sent()).toEqual([
    ["a", 1],
    ["b", 5],
  ]);
  calls[0]!.resolve();
  await flush();
  expect(sent().at(-1)).toEqual(["a", null]);
  expect(sent()).toHaveLength(3);
  calls[1]!.resolve();
  calls[2]!.resolve();
  await flush();
  expect(queue.getState().unsaved).toBe(0);
});

it("tries again after a failure without losing the answer, with the newest value", async () => {
  const { calls, queue, sent } = setup();
  queue.choose("a", 2);
  calls[0]!.reject(new TypeError("Failed to fetch"));
  await flush();
  expect(queue.getState()).toMatchObject({ chosen: { a: 2 }, unsaved: 1, retrying: true });
  await vi.advanceTimersByTimeAsync(1_000);
  expect(sent()).toEqual([
    ["a", 2],
    ["a", 2],
  ]);
  queue.choose("a", 3);
  calls[1]!.reject(new ApiError(503, "internal_error", ""));
  await flush();
  await vi.advanceTimersByTimeAsync(3_000);
  expect(sent().at(-1)).toEqual(["a", 3]);
  calls[2]!.resolve();
  await flush();
  expect(queue.getState()).toMatchObject({ unsaved: 0, retrying: false });
});

it("sends all waiting answers once one gets through again", async () => {
  const { calls, queue, sent } = setup();
  queue.choose("a", 1);
  queue.choose("b", 1);
  calls[0]!.reject(new TypeError());
  calls[1]!.reject(new TypeError());
  await flush();
  queue.choose("c", 1);
  expect(sent().slice(2)).toEqual([
    ["a", 1],
    ["b", 1],
    ["c", 1],
  ]);
  for (const call of calls.slice(2)) call.resolve();
  await flush();
  expect(queue.getState().unsaved).toBe(0);
  expect(calls).toHaveLength(5);
});

it.each(["success", "failure"])("does not resume on a late %s after leaving", async (outcome) => {
  const { calls, queue, sent } = setup();
  queue.choose("a", 1);
  queue.choose("a", 2);
  queue.pause();
  if (outcome === "success") calls[0]!.resolve();
  else calls[0]!.reject(new TypeError("Failed to fetch"));
  await vi.advanceTimersByTimeAsync(60_000);
  expect(sent()).toEqual([["a", 1]]);

  queue.sendAll();
  expect(sent().at(-1)).toEqual(["a", 2]);
});

it("stops when the server refuses, and says why", async () => {
  const { calls, queue } = setup();
  const error = new ApiError(409, "round_closed", "");
  queue.choose("a", 1);
  const settled = queue.settled(5_000);
  calls[0]!.reject(error);
  await flush();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(calls).toHaveLength(1);
  expect(queue.getState()).toMatchObject({ unsaved: 1, retrying: false, refused: error });
  expect(await settled).toBe(false);
});

it("waits for open requests, but not forever", async () => {
  const { calls, queue } = setup();
  expect(await queue.settled(0)).toBe(true);
  queue.choose("a", 1);
  const quick = queue.settled(1_000);
  await vi.advanceTimersByTimeAsync(1_000);
  expect(await quick).toBe(false);
  const later = queue.settled(1_000);
  calls[0]!.resolve();
  await flush();
  expect(await later).toBe(true);
});
