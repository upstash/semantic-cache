/* eslint-disable @typescript-eslint/no-non-null-assertion */
import { afterEach, describe, expect, test } from "bun:test";
import { SemanticCache } from "./semantic-cache";
import { sleep } from "bun";
import { Index } from "@upstash/vector";

const PROXIMITY_THRESHOLD = 0.9;
const DELAY_MS = 1000;
const TEST_PROXIMITY_VALID = 0.75;
const TEST_PROXIMITY_ABOVE = 1.5;
const TEST_PROXIMITY_BELOW = -0.5;
const EXPECTED_COMPUTE_COUNT = 2;
const cache = new SemanticCache({
  index: new Index(),
  minProximity: PROXIMITY_THRESHOLD,
});

const computeAsyncOslo = async () => {
  await sleep(100);
  return "oslo";
};

describe("semantic-cache", () => {
  afterEach(async () => {
    await cache.flush();
    await sleep(DELAY_MS);
  });

  test("should use default minProximity of 0.9", () => {
    const testCache = new SemanticCache({
      index: new Index(),
    });
    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-explicit-any
    expect((testCache as any).minProximity).toBe(PROXIMITY_THRESHOLD);
  });

  test("should clamp minProximity above 1 to 1", () => {
    const testCache = new SemanticCache({
      index: new Index(),
      minProximity: TEST_PROXIMITY_ABOVE,
    });
    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-explicit-any
    expect((testCache as any).minProximity).toBe(1);
  });

  test("should clamp minProximity below 0 to 0", () => {
    const testCache = new SemanticCache({
      index: new Index(),
      minProximity: TEST_PROXIMITY_BELOW,
    });
    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-explicit-any
    expect((testCache as any).minProximity).toBe(0);
  });

  test("should accept valid minProximity values", () => {
    const testCache = new SemanticCache({
      index: new Index(),
      minProximity: TEST_PROXIMITY_VALID,
    });
    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-explicit-any
    expect((testCache as any).minProximity).toBe(TEST_PROXIMITY_VALID);
  });

  test("should return cached value successfully", async () => {
    const cachedValue = "paris";
    await cache.set("capital of france", cachedValue);
    await sleep(DELAY_MS);
    const result = await cache.get("france's capital");

    expect(result).toBe(cachedValue);
  });

  test("should return cached values in bulk successfully", async () => {
    const cacheValues = [
      {
        question: "capital of france",
        answer: "paris",
      },
      {
        question: "best drink on a hot day",
        answer: "water",
      },
    ];

    for await (const pair of cacheValues) {
      await cache.set(pair.question, pair.answer);
    }
    await sleep(DELAY_MS);

    const result = await cache.get(cacheValues.map((p) => p.question));
    expect(result).toEqual(cacheValues.map((p) => p.answer));
  });

  test("should return cached value successfully", async () => {
    const cachedValue1 = "water";
    const cachedValue2 = "H2O";

    await cache.set("best drink on a hot day", cachedValue1);
    await cache.set("chemical formula for water", cachedValue2);
    await sleep(DELAY_MS);

    const firstResult = await cache.get("what to drink when it's hot");
    const secondResult = await cache.get("what is water's chemical formula");

    expect(firstResult).toBe(cachedValue1);
    expect(secondResult).toBe(cachedValue2);
  });

  test("should return undefined when doesn't exist", async () => {
    const firstResult = await cache.get("what to drink when it's hot");

    expect(firstResult).toBeUndefined();
  });

  test("should delete cached value from cache", async () => {
    const cachedValue1 = "water";
    const key = "best drink on a hot day";

    await cache.set(key, cachedValue1);
    await sleep(DELAY_MS);

    let firstResult = await cache.get("what to drink when it's hot");
    expect(firstResult).toBe(cachedValue1);

    await cache.delete(key);
    firstResult = await cache.get("what to drink when it's hot");

    expect(firstResult).toBeUndefined();
  });

  test("should work with namespaces", async () => {
    const cache1 = new SemanticCache({
      index: new Index(),
      minProximity: PROXIMITY_THRESHOLD,
      namespace: "cache1",
    });

    const cache2 = new SemanticCache({
      index: new Index(),
      minProximity: PROXIMITY_THRESHOLD,
      namespace: "cache2",
    });

    const cachedValue1 = "water";
    const cachedValue2 = "H2O";

    await cache1.set("best drink on a hot day", cachedValue1);
    await cache2.set("chemical formula for water", cachedValue2);
    await sleep(DELAY_MS);

    const result1 = await cache1.get("what to drink when it's hot");
    const result2 = await cache2.get("what is water's chemical formula");

    expect(result1).toBe(cachedValue1);
    expect(result2).toBe(cachedValue2);

    // Cleanup
    await cache1.flush();
    await cache2.flush();
  });

  test("should return cached value with score", async () => {
    const cachedValue = "paris";
    await cache.set("capital of france", cachedValue);
    await sleep(DELAY_MS);
    const result = await cache.getWithScore("france's capital");

    expect(result).toBeDefined();
    expect(result?.value).toBe(cachedValue);
    expect(result?.score).toBeGreaterThan(PROXIMITY_THRESHOLD);
    expect(result?.score).toBeLessThanOrEqual(1);
  });

  test("should return cached values with scores in bulk", async () => {
    const cacheValues = [
      {
        question: "capital of france",
        answer: "paris",
      },
      {
        question: "best drink on a hot day",
        answer: "water",
      },
    ];

    for await (const pair of cacheValues) {
      await cache.set(pair.question, pair.answer);
    }
    await sleep(DELAY_MS);

    const result = await cache.getWithScore(cacheValues.map((p) => p.question));
    expect(result).toHaveLength(cacheValues.length);

    for (const [index, item] of result.entries()) {
      expect(item).toBeDefined();
      expect(item?.value).toBe(cacheValues[index].answer);
      expect(item?.score).toBeGreaterThan(PROXIMITY_THRESHOLD);
      expect(item?.score).toBeLessThanOrEqual(1);
    }
  });

  test("should return undefined with getWithScore when doesn't exist", async () => {
    const result = await cache.getWithScore("nonexistent query");
    expect(result).toBeUndefined();
  });

  test("should return scores that help debug similarity", async () => {
    await cache.set("capital of turkey", "ankara");
    await sleep(DELAY_MS);

    const exactMatch = await cache.getWithScore("capital of turkey");
    const similarMatch = await cache.getWithScore("what is turkey's capital");

    expect(exactMatch).toBeDefined();
    expect(similarMatch).toBeDefined();
    expect(exactMatch?.score).toBeGreaterThan(PROXIMITY_THRESHOLD);
    expect(similarMatch?.score).toBeGreaterThan(PROXIMITY_THRESHOLD);
  });

  test("should compute and cache value on miss with getOrSet", async () => {
    let computeCalled = false;
    const computeFunction = () => {
      computeCalled = true;
      return "tokyo";
    };

    const result = await cache.getOrSet("capital of japan", computeFunction);
    expect(result).toBe("tokyo");
    expect(computeCalled).toBe(true);

    await sleep(DELAY_MS);

    computeCalled = false;
    const cachedResult = await cache.getOrSet("capital of japan", computeFunction);
    expect(cachedResult).toBe("tokyo");
    expect(computeCalled).toBe(false);
  });

  test("should return cached value without computing with getOrSet", async () => {
    await cache.set("capital of spain", "madrid");
    await sleep(DELAY_MS);

    let computeCalled = false;
    const computeFunction = () => {
      computeCalled = true;
      return "barcelona";
    };

    const result = await cache.getOrSet("spain's capital", computeFunction);
    expect(result).toBe("madrid");
    expect(computeCalled).toBe(false);
  });

  test("should handle bulk getOrSet with all misses", async () => {
    const keys = ["capital of italy", "capital of germany"];
    const expected = ["rome", "berlin"];
    let computeCount = 0;
    const computeFunctions = expected.map((value) => () => {
      computeCount++;
      return value;
    });

    const result = await cache.getOrSet(keys, computeFunctions);
    expect(result).toEqual(expected);
    expect(computeCount).toBe(EXPECTED_COMPUTE_COUNT);

    await sleep(DELAY_MS);

    computeCount = 0;
    const cachedResult = await cache.getOrSet(keys, computeFunctions);
    expect(cachedResult).toEqual(expected);
    expect(computeCount).toBe(0);
  });

  test("should handle bulk getOrSet with mixed hits and misses", async () => {
    await cache.set("capital of portugal", "lisbon");
    await sleep(DELAY_MS);

    const keys = ["capital of portugal", "capital of greece"];
    const expected = ["lisbon", "athens"];
    let computeCount = 0;
    const computeFunctions = [
      () => {
        computeCount++;
        return "wrong";
      },
      () => {
        computeCount++;
        return "athens";
      },
    ];

    const result = await cache.getOrSet(keys, computeFunctions);
    expect(result).toEqual(expected);
    expect(computeCount).toBe(1);
  });

  test("should handle async compute functions in getOrSet", async () => {
    const result = await cache.getOrSet("capital of norway", computeAsyncOslo);
    expect(result).toBe("oslo");
  });
});
