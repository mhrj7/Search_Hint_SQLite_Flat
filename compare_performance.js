const fs = require('fs');
const Database = require('better-sqlite3');
const { performance } = require('perf_hooks');

// 1. Setup Databases
if (fs.existsSync('db_old.sqlite')) fs.unlinkSync('db_old.sqlite');
if (fs.existsSync('db_new.sqlite')) fs.unlinkSync('db_new.sqlite');

const dbOld = new Database('db_old.sqlite');
const dbNew = new Database('db_new.sqlite');

dbOld.pragma('journal_mode = WAL');
dbNew.pragma('journal_mode = WAL');

// Old Schema (Relational)
dbOld.exec(`
    CREATE TABLE search_data (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        primary_val TEXT,
        lower_primary TEXT,
        secondary_val TEXT,
        UNIQUE(lower_primary, secondary_val, primary_val)
    );
    CREATE TABLE search_aliases (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        alias_val TEXT,
        lower_alias TEXT,
        search_data_id INTEGER,
        FOREIGN KEY(search_data_id) REFERENCES search_data(id),
        UNIQUE(lower_alias, search_data_id)
    );
    CREATE INDEX idx_lower_primary ON search_data(lower_primary);
    CREATE INDEX idx_lower_alias ON search_aliases(lower_alias);
`);

// New Schema (Flat)
dbNew.exec(`
    CREATE TABLE locations (
        L_id INTEGER,
        City TEXT,
        State TEXT,
        PRIMARY KEY(City, State)
    ) WITHOUT ROWID;
`);

// 2. Ingest Data
console.log('Ingesting data into both databases...');

// Ingest Old (using manager_cities.csv data for test)
const insertMainOld = dbOld.prepare(`INSERT OR IGNORE INTO search_data (primary_val, lower_primary, secondary_val) VALUES (?, ?, ?)`);
const insertNew = dbNew.prepare(`INSERT OR IGNORE INTO locations (L_id, City, State) VALUES (?, ?, ?)`);

const lines = fs.readFileSync('manager_cities.csv', 'utf8').split('\n').slice(1);

dbOld.transaction(() => {
    for (const line of lines) {
        if(!line.trim()) continue;
        const [lid, city, state] = line.split(',');
        const c = city.replace(/"/g, '').trim();
        const s = state.replace(/"/g, '').trim();
        insertMainOld.run(c, c.toLowerCase(), s);
    }
})();

dbNew.transaction(() => {
    for (const line of lines) {
        if(!line.trim()) continue;
        const [lid, city, state] = line.split(',');
        const c = city.replace(/"/g, '').trim();
        const s = state.replace(/"/g, '').trim();
        insertNew.run(lid, c, s);
    }
})();

// 3. Prepare Queries
const stmtOld = dbOld.prepare(`
    SELECT sd.primary_val AS "primary", sd.secondary_val AS "secondary"
    FROM search_data sd
    LEFT JOIN search_aliases sa ON sd.id = sa.search_data_id
    WHERE sd.lower_primary LIKE ? OR sa.lower_alias LIKE ?
    GROUP BY sd.primary_val, sd.secondary_val
    LIMIT 20
`);

const stmtNew = dbNew.prepare(`
    SELECT L_id AS "id", City AS "primary", State AS "secondary"
    FROM locations
    WHERE City LIKE ?
    LIMIT 20
`);

const prefixLower = 'mys%';
const prefixOriginal = 'Mys%';

// 4. Test Response Payload (Response Text)
console.log('\n--- RESPONSE PAYLOAD COMPARISON ---');
const resOld = stmtOld.all(prefixLower, prefixLower);
console.log('OLD APPROACH Response for "mys":');
console.log(JSON.stringify(resOld, null, 2));

const resNew = stmtNew.all(prefixOriginal);
console.log('\nNEW APPROACH Response for "Mys":');
console.log(JSON.stringify(resNew, null, 2));

// 5. Benchmark Speed
console.log('\n--- SPEED BENCHMARK (10,000 iterations) ---');
const iterations = 10000;

// Warmup
for(let i=0; i<100; i++) { stmtOld.all(prefixLower, prefixLower); stmtNew.all(prefixOriginal); }

let start = performance.now();
for(let i=0; i<iterations; i++) stmtOld.all(prefixLower, prefixLower);
let end = performance.now();
const timeOld = end - start;

start = performance.now();
for(let i=0; i<iterations; i++) stmtNew.all(prefixOriginal);
end = performance.now();
const timeNew = end - start;

console.log(`OLD APPROACH: ${(timeOld / iterations).toFixed(4)} ms per query`);
console.log(`NEW APPROACH: ${(timeNew / iterations).toFixed(4)} ms per query`);
console.log(`Difference: New approach is ${(timeOld / timeNew).toFixed(2)}x faster!`);
