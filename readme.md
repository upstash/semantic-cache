# Semantic Cache

Semantic Cache is a tool for caching natural text based on semantic similarity. It's ideal for any task that involves querying or retrieving information based on meaning, such as natural language classification or caching AI responses. Two pieces of text can be similar but not identical (e.g., "great places to check out in Spain" vs. "best places to visit in Spain"). Traditional caching doesn't recognize this semantic similarity and misses opportunities for reuse.

Semantic Cache allows you to:

- Easily classify natural text into predefined categories
- Avoid redundant LLM work by caching AI responses
- Reduce API latency by responding to similar queries with already cached values

<img src="./assets/how-semantic-cache-works.png" width="700">

## Highlights

- **Uses semantic similarity**: Stores cache entries by their meaning, not just the literal characters
- **Handles synonyms**: Recognizes and handles synonyms
- **Multi-language support**: Works across different languages (if configured with multilingual vector models)
- **Complex query support**: Understands long and nested user queries
- **Easy integration**: Simple API for usage in Node.js applications
- **Customizable**: Set a custom proximity threshold to filter out less relevant results
- **Score visibility**: Retrieve similarity scores to tune thresholds and debug cache behavior
- **Cache-or-compute pattern**: Automatically compute and cache expensive operations on misses

## Getting Started

### Prerequisites

- An Upstash Vector database (create one [here](https://console.upstash.com/vector))

### Installation

Install the package:

```bash
npm install @upstash/semantic-cache @upstash/vector
```

### Setup

First, create an Upstash Vector database [here](https://console.upstash.com/vector). You'll need the `url` and `token` credentials to connect your semantic cache. Important: Choose any pre-made embedding model when creating your database.

> [!NOTE]  
> Different embedding models are great for different use cases. For example, if low latency is a priority, choose a model with a smaller dimension size like `bge-small-en-v1.5`. If accuracy is important, choose a model with more dimensions.

Create a `.env` file in the root directory of your project and add your Upstash Vector URL and token:

```plaintext
UPSTASH_VECTOR_REST_URL=https://example.upstash.io
UPSTASH_VECTOR_REST_TOKEN=your_secret_token_here
```

### Using Semantic Cache

Here’s how you can use Semantic Cache in your Node.js application:

```typescript
import { SemanticCache } from "@upstash/semantic-cache";
import { Index } from "@upstash/vector";

// 👇 your vector database
const index = new Index();

// 👇 your semantic cache (minProximity is optional, defaults to 0.9)
const semanticCache = new SemanticCache({ index });

async function runDemo() {
  await semanticCache.set("Capital of Turkey", "Ankara");
  await delay(1000);

  // 👇 outputs: "Ankara"
  const result = await semanticCache.get("What is Turkey's capital?");
  console.log(result);
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

runDemo();
```

### The `minProximity` Parameter

The `minProximity` parameter ranges from `0` to `1` and is **optional** (defaults to `0.9`). It lets you define the minimum relevance score to determine a cache hit. The higher this number, the more similar your user input must be to the cached content to be a hit. In practice, a score of 0.95 indicates a very high similarity, while a score of 0.75 already indicates a low similarity. For example, a value of 1.00, the highest possible, would only accept an _exact_ match of your user query and cache content as a cache hit.

Values outside the range are automatically clamped to valid bounds (e.g., `-0.5` becomes `0`, `1.5` becomes `1`).

### Namespace Support

You can seperate your data into partitions with namespaces.

```typescript
import { SemanticCache } from "@upstash/semantic-cache";
import { Index } from "@upstash/vector";

// 👇 your vector database
const index = new Index();

// 👇 your semantic cache
const semanticCache = new SemanticCache({ index, minProximity: 0.95, namespace: "user1" });

await semanticCache.set("Capital of Turkey", "Ankara");
```

## Examples

The following examples demonstrate how you can utilize Semantic Cache in various use cases:

> [!NOTE]  
> We add a 1-second delay after setting the data to allow time for the vector index to update. This delay is necessary to ensure that the data is available for retrieval.

### Basic Semantic Retrieval

```typescript
await semanticCache.set("Capital of France", "Paris");
await delay(1000);

// 👇 outputs "Paris"
const result = await semanticCache.get("What's the capital of France?");
```

### Handling Synonyms

```typescript
await semanticCache.set("largest city in USA by population", "New York");
await delay(1000);

// 👇 outputs "New York"
const result = await semanticCache.get("which is the most populated city in the USA?");
```

### Multilingual Queries

Note: Your embedding model needs to support the languages you intend to use.

```typescript
await semanticCache.set("German Chancellor", "Olaf Scholz");
await delay(1000);

// 👇 "Who is the chancellor of Germany?" -> outputs "Olaf Scholz"
const result = await semanticCache.get("Wer ist der Bundeskanzler von Deutschland?");
```

### Complex Queries

```typescript
await semanticCache.set("year in which the Berlin wall fell", "1989");
await delay(1000);

// 👇 outputs "1989"
const result = await semanticCache.get("what's the year the Berlin wall destroyed?");
```

### Different Contexts

```typescript
await semanticCache.set("the chemical formula for water", "H2O");
await semanticCache.set("the healthiest drink on a hot day", "water");

await delay(1000);

// 👇 outputs "water"
const result = await semanticCache.get("what should i drink when it's hot outside?");

// 👇 outputs "H2O"
const result = await semanticCache.get("tell me water's chemical formula");
```

### Getting Similarity Scores with `getWithScore`

Use `getWithScore()` to retrieve both the cached value and its similarity score. This is useful for debugging, tuning your `minProximity` threshold, or comparing embedding models.

```typescript
import { SemanticCache, type CacheWithScoreResult } from "@upstash/semantic-cache";

await semanticCache.set("Capital of France", "Paris");
await delay(1000);

const result = await semanticCache.getWithScore("What's the capital of France?");
console.log(result);
// 👇 outputs: { value: "Paris", score: 0.96 }

if (result && result.score > 0.95) {
  console.log(`High confidence match: ${result.value}`);
}
```

**Bulk retrieval with scores:**

```typescript
const results = await semanticCache.getWithScore(["capital of Spain", "capital of Italy"]);

for (const result of results) {
  if (result) {
    console.log(`${result.value} (confidence: ${result.score})`);
  }
}
```

### Cache-or-Compute with `getOrSet`

Use `getOrSet()` to automatically compute and cache values on cache misses. This pattern is ideal for expensive operations like LLM calls.

```typescript
async function getCapital(country: string) {
  return await semanticCache.getOrSet(`capital of ${country}`, async () => {
    // This only runs on cache miss
    const response = await fetch(`https://api.example.com/capital?country=${country}`);
    return await response.text();
  });
}

// First call: computes and caches
const result1 = await getCapital("Japan"); // 👉 Calls API, returns "Tokyo"
await delay(1000);

// Second call: returns cached value
const result2 = await getCapital("Japan"); // 👉 Returns cached "Tokyo", no API call
```

**Bulk cache-or-compute:**

```typescript
const countries = ["Germany", "Italy", "Spain"];
const capitals = await semanticCache.getOrSet(
  countries.map((c) => `capital of ${c}`),
  countries.map((c) => async () => {
    // Only called for cache misses
    return await fetchCapitalFromAPI(c);
  })
);

console.log(capitals); // 👇 ["Berlin", "Rome", "Madrid"]
```

## API Reference

### `get(key: string): Promise<string | undefined>`

Retrieve a cached value by semantic similarity.

### `get(keys: string[]): Promise<(string | undefined)[]>`

Retrieve multiple cached values in parallel.

### `getWithScore(key: string): Promise<CacheWithScoreResult | undefined>`

Retrieve a cached value with its similarity score.

**Returns:** `{ value: string, score: number }` or `undefined`

### `getWithScore(keys: string[]): Promise<(CacheWithScoreResult | undefined)[]>`

Retrieve multiple cached values with scores in parallel.

### `getOrSet(key: string, computeFunction: () => Promise<string> | string): Promise<string>`

Get from cache or compute and store if missing.

### `getOrSet(keys: string[], computeFunctions: (() => Promise<string> | string)[]): Promise<string[]>`

Bulk get-or-compute operation. Only computes values for cache misses.

### `set(key: string, value: string): Promise<void>`

Store a key-value pair in the cache.

### `set(keys: string[], values: string[]): Promise<void>`

Store multiple key-value pairs in a single batch operation.

### `delete(key: string): Promise<number>`

Delete a cached entry by exact key match.

### `bulkDelete(keys: string[]): Promise<number>`

Delete multiple cached entries.

### `flush(): Promise<void>`

Clear all cached entries (respects namespace if configured).

## Contributing

We appreciate your contributions! If you'd like to contribute to this project, please fork the repository, make your changes, and submit a pull request.

## License

Distributed under the MIT License. See `LICENSE` for more information.
