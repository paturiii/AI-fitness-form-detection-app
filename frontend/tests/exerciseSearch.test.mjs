import assert from "node:assert/strict";
import test from "node:test";
import { createExerciseSearch, findLastAttempt } from "../src/services/exerciseSearch.ts";

const search = createExerciseSearch([
  "Incline Bench Press", "Bench Press", "bench_press", "Push-Up",
  "Leg Press", "Deadlift", "Custom Cable Twist",
]);

test("exact names outrank partial matches and formatting duplicates collapse", () => {
  assert.deepEqual(search("bench press"), ["Bench Press", "Incline Bench Press"]);
  assert.equal(search("push up")[0], "Push-Up");
  assert.equal(search("bench")[0], "Bench Press");
});

test("typos and partial custom exercise names suggest recorded names", () => {
  assert.equal(search("bnch press")[0], "Bench Press");
  assert.equal(search("deadlfit")[0], "Deadlift");
  assert.equal(search("cable twsit")[0], "Custom Cable Twist");
  assert.deepEqual(search("zzzzzz"), []);
});

test("empty input shows up to five suggestions in source order", () => {
  assert.equal(search("")[0], "Incline Bench Press");
  assert.equal(search("").length, 5);
});

test("abbreviations resolve only to available exercises", () => {
  const aliases = { rdl: "Romanian Deadlift", ohp: "Overhead Press" };
  const find = createExerciseSearch(["Deadlift", "Romanian Deadlift"], aliases);
  assert.equal(find("rdl")[0], "Romanian Deadlift");
  assert.ok(!find("ohp").includes("Overhead Press"));
});

test("short swaps work and equally strong substring results retain history priority", () => {
  const find = createExerciseSearch(["Overhead Press", "Leg Press", "Squat", "Bench Press"]);
  assert.equal(find("press")[0], "Overhead Press");
  assert.equal(find("sqaut")[0], "Squat");
  assert.equal(find("bnech")[0], "Bench Press");
});

test("last attempts match formatted names and ignore inherited keys", () => {
  const attempts = { benchpress: { sets: [{ reps: 8, weight: 100 }] } };
  assert.equal(findLastAttempt(attempts, " BENCH_press "), attempts.benchpress);
  assert.equal(findLastAttempt(attempts, "constructor"), undefined);
  assert.equal(findLastAttempt(undefined, "Squat"), undefined);
  assert.equal(findLastAttempt({ constructor: attempts.benchpress }, "constructor"), attempts.benchpress);
});
