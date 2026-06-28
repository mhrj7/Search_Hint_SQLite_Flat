const fs = require('fs');
const Database = require('better-sqlite3');
const db = new Database('search_data.db');

db.exec(`DROP TABLE IF EXISTS locations;`);
db.exec(`
    CREATE TABLE locations (
        L_id INTEGER,
        City TEXT,
        State TEXT,
        PRIMARY KEY(City, State)
    ) WITHOUT ROWID;
`);

const data = JSON.parse(fs.readFileSync('Location.json', 'utf8'));
const insert = db.prepare('INSERT OR IGNORE INTO locations (L_id, City, State) VALUES (?, ?, ?)');

db.transaction(() => {
    let id = 1;
    for (const row of data) {
        if (!row.city) continue;
        insert.run(id, row.city, row.state_name || '');
        id++;
    }
})();
console.log('Ingested rows into flat locations table without COLLATE NOCASE.');
