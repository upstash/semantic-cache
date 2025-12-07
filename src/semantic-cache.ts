import type { Index } from "@upstash/vector";

const DEFAULT_MIN_PROXIMITY = 0.9;

export type CacheWithScoreResult = {
  value: string;
  score: number;
};

type SemanticCacheConfig = {
  /**
   * A value between 0 and 1. If you set is to 1.0 then it acts like a hash map which means only exact lexical matches will be returned.
   * If you set it to 0.0 then it acts like a full text search query which means a value with the best proximity score (closest value) will be returned.
   * @default 0.9
   */
  minProximity?: number;
  /**
   * Upstash serverless vector client
   */
  index: Index;

  /**
   * Optional namespace for the cache
   */
  namespace?: string;
};

export class SemanticCache {
  private minProximity: number;
  private index: Index;
  private namespace?: string;

  constructor(config: SemanticCacheConfig) {
    const proximity = config.minProximity ?? DEFAULT_MIN_PROXIMITY;
    this.minProximity = Math.max(0, Math.min(1, proximity));

    if (config.namespace) {
      this.index = config.index.namespace(config.namespace) as unknown as Index;
      this.namespace = config.namespace;
    } else {
      this.index = config.index;
    }
  }

  async get(key: string): Promise<string | undefined>;
  async get(keys: string[]): Promise<(string | undefined)[]>;

  async get(keyOrKeys: string | string[]): Promise<string | undefined | (string | undefined)[]> {
    if (typeof keyOrKeys === "string") {
      const result = await this.queryKey(keyOrKeys);
      return result;
    }

    if (Array.isArray(keyOrKeys)) {
      // Multiple keys fetch
      const results = await Promise.all(keyOrKeys.map((key) => this.queryKey(key)));
      return results;
    }
  }

  async getWithScore(key: string): Promise<CacheWithScoreResult | undefined>;
  async getWithScore(keys: string[]): Promise<(CacheWithScoreResult | undefined)[]>;

  async getWithScore(
    keyOrKeys: string | string[]
  ): Promise<CacheWithScoreResult | undefined | (CacheWithScoreResult | undefined)[]> {
    if (typeof keyOrKeys === "string") {
      const result = await this.queryKeyWithScore(keyOrKeys);
      return result;
    }

    if (Array.isArray(keyOrKeys)) {
      const results = await Promise.all(keyOrKeys.map((key) => this.queryKeyWithScore(key)));
      return results;
    }
  }

  private async queryKey(key: string): Promise<string | undefined> {
    const result = await this.index.query({
      data: key,
      topK: 1,
      includeVectors: false,
      includeMetadata: true,
    });
    if (result.length > 0 && result[0].score > this.minProximity) {
      return result[0]?.metadata?.value as string;
    }
    return;
  }

  private async queryKeyWithScore(key: string): Promise<CacheWithScoreResult | undefined> {
    const result = await this.index.query({
      data: key,
      topK: 1,
      includeVectors: false,
      includeMetadata: true,
    });
    if (result.length > 0 && result[0].score > this.minProximity) {
      return {
        value: result[0]?.metadata?.value as string,
        score: result[0].score,
      };
    }
    return;
  }

  async set(key: string, value: string): Promise<void>;
  async set(keys: string[], values: string[]): Promise<void>;

  async set(keyOrKeys: string | string[], valueOrValues?: string | string[]): Promise<void> {
    if (typeof keyOrKeys === "string" && typeof valueOrValues === "string") {
      await this.index.upsert({
        id: keyOrKeys,
        data: keyOrKeys,
        metadata: { value: valueOrValues },
      });
    }

    if (Array.isArray(keyOrKeys) && Array.isArray(valueOrValues)) {
      const upserts = keyOrKeys.map((key, index) => ({
        id: key,
        data: key,
        metadata: { value: valueOrValues[index] },
      }));
      await this.index.upsert(upserts);
    }
  }

  async getOrSet(key: string, computeFunction: () => Promise<string> | string): Promise<string>;
  async getOrSet(
    keys: string[],
    computeFunctions: (() => Promise<string> | string)[]
  ): Promise<string[]>;

  async getOrSet(
    keyOrKeys: string | string[],
    computeFunctionOrFunctions?:
      | (() => Promise<string> | string)
      | (() => Promise<string> | string)[]
  ): Promise<string | string[]> {
    if (typeof keyOrKeys === "string" && typeof computeFunctionOrFunctions === "function") {
      const cached = await this.get(keyOrKeys);
      if (cached !== undefined) {
        return cached;
      }
      const computed = await computeFunctionOrFunctions();
      await this.set(keyOrKeys, computed);
      return computed;
    }

    if (Array.isArray(keyOrKeys) && Array.isArray(computeFunctionOrFunctions)) {
      const cached = await this.get(keyOrKeys);
      const results: string[] = [];

      const toCompute: {
        index: number;
        key: string;
        fn: () => Promise<string> | string;
      }[] = [];

      for (const [index, value] of cached.entries()) {
        if (value === undefined) {
          toCompute.push({ index, key: keyOrKeys[index], fn: computeFunctionOrFunctions[index] });
        } else {
          results[index] = value;
        }
      }

      if (toCompute.length > 0) {
        const computed = await Promise.all(toCompute.map((item) => item.fn()));
        const keysToSet: string[] = [];
        const valuesToSet: string[] = [];

        for (const [itemIndex, item] of toCompute.entries()) {
          results[item.index] = computed[itemIndex];
          keysToSet.push(item.key);
          valuesToSet.push(computed[itemIndex]);
        }

        await this.set(keysToSet, valuesToSet);
      }

      return results;
    }

    throw new Error("Invalid arguments for getOrSet");
  }

  async delete(key: string): Promise<number> {
    const result = await this.index.delete(key);
    return result.deleted;
  }

  async bulkDelete(keys: string[]): Promise<number> {
    const result = await this.index.delete(keys);
    return result.deleted;
  }

  async flush(): Promise<void> {
    if (this.namespace) {
      await this.index.reset({ namespace: this.namespace });
      return;
    }

    await this.index.reset();
  }
}
