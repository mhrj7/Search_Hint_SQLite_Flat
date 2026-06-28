const Database = require('better-sqlite3');
const db = new Database('search_data.db');
db.pragma('journal_mode = WAL');

const stmt = db.prepare(`
    SELECT L_id AS "id", City AS "primary", State AS "secondary"
    FROM locations
    WHERE City LIKE ?
    LIMIT 20
`);

const query = 'm%';

// Warm up
for (let i = 0; i < 100; i++) {
    stmt.all(query);
}

// Measure
const start = performance.now();
const iterations = 1000;
for (let i = 0; i < iterations; i++) {
    stmt.all(query);
}
const end = performance.now();

const avgMs = (end - start) / iterations;
console.log(`Average FLAT search query time (Without COLLATE): ${avgMs.toFixed(3)} ms`);
