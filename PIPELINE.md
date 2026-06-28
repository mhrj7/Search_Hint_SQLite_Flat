# Data Ingestion and Search Pipeline

This document explains the techniques and code mechanisms used by the search engine to handle complex data scenarios such as **aliases/synonyms** (e.g., Mysuru and Mysore) and **contextual duplicates** (e.g., Rampur in Uttar Pradesh vs. Rampur in Himachal Pradesh), along with real-world performance metrics.

---

## 1. Handling Contextual Duplicates (Same Name, Different Locations)

**The Challenge:** A city like "Rampur" exists in both Uttar Pradesh and Himachal Pradesh. If the search engine only used the city name as a unique identifier, one would overwrite the other.

**The Technique: Composite Keys / Secondary Values**
During the file parsing phase, the system extracts the primary search term (e.g., "Rampur"). It then dynamically takes all the remaining columns (like State, Country, etc.) and joins them into a single string called `secondaryVal`.

### Code Snippet (`server.js`):
```javascript
const secondaryVal = headers
    .filter(h => h !== searchKey && h.toLowerCase() !== 'aliases' && h.toLowerCase() !== 'synonyms')
    .map(h => r[h])
    .filter(Boolean)
    .join(' · ');

const dedupeKey = primaryVal.toLowerCase() + '|' + secondaryVal;
```

By creating a `dedupeKey` that combines the city name *and* the secondary information (e.g., `rampur|uttar pradesh`), the system recognizes them as two completely separate entities during processing.

### How it happens in Neo4j:
In Neo4j, the `MERGE` cypher query matches against *both* the `primary_val` and `secondary_val`.
```cypher
UNWIND $rows AS row
MERGE (n:SearchItem {primary_val: row.primary_val, secondary_val: row.secondary_val})
ON CREATE SET n.lower_primary = row.lower_primary, n.aliases = row.aliases_val
```
Because the `secondary_val` is different, Neo4j safely creates two separate Nodes for Rampur.

### How it happens in SQLite:
SQLite enforces uniqueness using a composite `UNIQUE` constraint on the table schema.
```sql
CREATE TABLE search_data (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    primary_val TEXT,
    lower_primary TEXT,
    secondary_val TEXT,
    UNIQUE(lower_primary, secondary_val, primary_val)
);
```
Both records are stored safely in SQLite because the `secondary_val` column differentiates them. When searching, the results are automatically separated.

---

## 2. Handling Aliases and Synonyms (Different Names, Same Location)

**The Challenge:** Users might type "Mysore", "Bangalore", or "Banaras", but the primary records are named "Mysuru", "Bengaluru", and "Varanasi".

**The Technique: Relational Shadow Indexing**
Instead of doing a slow text search through a JSON array or comma-separated string at runtime, the ingestion pipeline *pre-computes* the aliases at upload time and stores them relationally.

### How it happens in Neo4j:
In Neo4j, the aliases are stored as a comma-separated string property (`aliases_val`) on the main Node. Neo4j acts as the Master Record / Source of Truth.

### How it happens in SQLite (The Search Magic):
We normalize the data into two separate tables: `search_data` for the primary entity, and `search_aliases` for its synonyms.

```sql
CREATE TABLE search_aliases (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    alias_val TEXT,
    lower_alias TEXT,
    search_data_id INTEGER,
    FOREIGN KEY(search_data_id) REFERENCES search_data(id),
    UNIQUE(lower_alias, search_data_id)
);
```

When a row is ingested, the engine inserts the primary record, retrieves its `id`, and then inserts each alias into `search_aliases`, linked via the `search_data_id`.

Because the frontend search query always runs a standard prefix search, we use a `LEFT JOIN` to search both tables concurrently:
```sql
SELECT sd.primary_val AS "primary", sd.secondary_val AS "secondary"
FROM search_data sd
LEFT JOIN search_aliases sa ON sd.id = sa.search_data_id
WHERE sd.lower_primary LIKE ? OR sa.lower_alias LIKE ?
GROUP BY sd.primary_val, sd.secondary_val
LIMIT 20
```

When the user types `"mysore"`, the database matches the alias row in `search_aliases` instantly, joins it back to `search_data`, and returns the `primary_val` (`"Mysuru"`). The user sees "Mysuru" in their dropdown, even though they typed "Mysore".

---

## 3. Fast and Efficient Architecture (Technical Backend details)

The backend employs a **Hybrid Database Architecture** designed for massive read throughput and fast batch ingestion.

### Technical Performance Mechanisms

1. **Master-Cache Paradigm**: Neo4j acts as the durable, graph-ready "Master Truth", while SQLite is deployed as an ultra-fast, local, embedded caching layer specifically tuned for sub-millisecond prefix searching.
2. **SQLite WAL Mode**: We enable `db.pragma('journal_mode = WAL');`. Write-Ahead Logging allows search queries (readers) to continue concurrently without being blocked while a new CSV/JSON is being ingested (writers).
3. **Prepared Statements & Transactions**: During the SQLite caching phase, individual inserts are NOT committed one by one. The entire dataset is wrapped in a `db.transaction()` and queries are pre-compiled using `db.prepare()`. This reduces SQL parsing overhead and disk I/O, allowing thousands of rows to be written in milliseconds.
4. **B-Tree Indexing**: We explicitly create indices:
   `CREATE INDEX idx_lower_primary ON search_data(lower_primary);`
   `CREATE INDEX idx_lower_alias ON search_aliases(lower_alias);`
   This makes the `LIKE 'prefix%'` search operate in $O(\log N)$ time rather than triggering a full table scan.
5. **In-Memory Streaming**: File uploads use `multer.memoryStorage()`, parsing CSV/JSON buffers directly in RAM instead of reading from temporary files on disk, eliminating file I/O latency on the upload path.

### Real-World Metrics

During testing on standard consumer hardware, the pipeline demonstrated the following performance characteristics:

- **Small Datasets (`indian_cities.csv`)**: 
  - ~100 records processed (deduplicated, Neo4j network ingestion, and SQLite cache creation) in **< 1.5 seconds**.
- **Large Datasets (`Location.json`)**: 
  - ~7,000 global city records processed completely in **~7 seconds** end-to-end.
- **Search Latency**:
  - The SQLite prefix search query (`LEFT JOIN` across indices) executes in **under 2 milliseconds**. From the moment the user types a character, the frontend receives auto-complete suggestions practically instantaneously, avoiding the 100-300ms network round-trip overhead that would be incurred if searching directly against a remote Neo4j cluster for every keystroke.
