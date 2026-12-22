import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import { CONFIRM_MS, Drafts, SEND_MS } from "../src/drafts.ts";
import type { Setting, Value } from "../src/settings.ts";

let real: Value;
let gone: boolean;
let sent: Value[];
let failures: [string, unknown][];
let answer: () => Promise<unknown>;
let drafts: Drafts;

const setting = (): Setting => ({
  id: "a", entity: "number.a", name: "A", label: "Group: A",
  control: { kind: "number", value: real as number, min: 0, max: 100, step: 0.1, decimals: 1, unit: "%" },
});
const settled = () => new Promise<void>((resolve) => setImmediate(resolve));

beforeEach(() => {
  mock.timers.reset();
  mock.timers.enable({ apis: ["setTimeout"] });
  [real, gone, sent, failures] = [35, false, [], []];
  answer = async () => undefined;
  drafts = new Drafts({
    find: (id) => (gone || id !== "a" ? undefined : setting()),
    save: (_, value) => (sent.push(value), answer()),
    changed: () => undefined,
    failed: (label, error) => failures.push([label, error]),
  });
});

test("several quick taps are sent as one change, after a pause", () => {
  for (const value of [36, 37, 38]) {
    drafts.set(setting(), value);
    mock.timers.tick(SEND_MS - 1);
  }
  assert.deepEqual([drafts.value(setting()), sent], [38, []]);
  mock.timers.tick(1);
  assert.deepEqual(sent, [38]);
});

test("a value that is back where it was is not sent", () => {
  drafts.set(setting(), 36);
  drafts.set(setting(), 35);
  mock.timers.tick(SEND_MS);
  assert.deepEqual([sent, drafts.waiting("a")], [[], false]);
});

test("but it is sent when the other value is already on its way", async () => {
  drafts.set(setting(), 36);
  mock.timers.tick(SEND_MS);
  await settled();
  drafts.set(setting(), 35);
  mock.timers.tick(SEND_MS);
  assert.deepEqual(sent, [36, 35]);
});

test("the new value stays until the unit confirms it, also when it is rounded there", async () => {
  drafts.set(setting(), 36.1);
  mock.timers.tick(SEND_MS);
  await settled();
  drafts.settle();
  assert.deepEqual([drafts.value(setting()), drafts.waiting("a")], [36.1, true]);
  real = 36.099998;
  drafts.settle();
  assert.equal(drafts.waiting("a"), false);
  mock.timers.tick(CONFIRM_MS);
  assert.deepEqual(failures, []);
});

test("a confirmation that comes before the answer of the service counts", async () => {
  answer = async () => { real = 36; drafts.settle(); };
  drafts.set(setting(), 36);
  mock.timers.tick(SEND_MS);
  await settled();
  assert.equal(drafts.waiting("a"), false);
});

test("an error returns to the real value and is reported", async () => {
  const error = new Error("no answer");
  answer = () => Promise.reject(error);
  drafts.set(setting(), 36);
  mock.timers.tick(SEND_MS);
  await settled();
  assert.deepEqual([drafts.value(setting()), failures], [35, [["Group: A", error]]]);
});

test("an old error does not undo a newer change", async () => {
  answer = () => Promise.reject(new Error("no answer"));
  drafts.set(setting(), 36);
  mock.timers.tick(SEND_MS);
  drafts.set(setting(), 37);
  await settled();
  assert.deepEqual([drafts.value(setting()), failures], [37, []]);
});

test("without a confirmation the real value returns", async () => {
  drafts.set(setting(), 36);
  mock.timers.tick(SEND_MS);
  await settled();
  mock.timers.tick(CONFIRM_MS);
  assert.deepEqual([drafts.value(setting()), failures], [35, [["Group: A", undefined]]]);
});

test("a setting that is gone before the pause ends is not sent", () => {
  drafts.set(setting(), 36);
  gone = true;
  mock.timers.tick(SEND_MS);
  assert.deepEqual([sent, failures], [[], [["Group: A", undefined]]]);
});

test("a switch is sent at once", () => {
  drafts.set(setting(), 36, 0);
  mock.timers.tick(0);
  assert.deepEqual(sent, [36]);
});

test("a setting that is gone after it was sent is forgotten without a complaint", async () => {
  drafts.set(setting(), 36);
  mock.timers.tick(SEND_MS);
  await settled();
  gone = true;
  drafts.settle();
  mock.timers.tick(CONFIRM_MS);
  assert.deepEqual([drafts.waiting("a"), failures], [false, []]);
});
