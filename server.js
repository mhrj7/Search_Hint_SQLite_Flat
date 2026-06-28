console.log("Starting server (FLAT APPROACH)...");
const express = require('express');
const cors    = require('cors');
const path    = require('path');
const multer  = require('multer');
const csv     = require('csv-parser');
require('dotenv').config();
const { Readable } = require('stream');
const Database = require('better-sqlite3');

const app  = express();
const port = 3000;

app.use(cors());
app.use(express.static(path.join(__dirname, 'frontend')));

// Multer: keep uploaded file in RAM
const upload = multer({ storage: multer.memoryStorage() });

// ── Database Setup ────────────────────────────────────────────────────────────
const dbPath = path.join(__dirname, 'search_data.db');
const db = new Database(dbPath, { timeout: 5000 });

// Optimize SQLite for better concurrency and fewer locks
db.pragma('journal_mode = WAL');

// Create tables if they don't exist
db.exec(`
  CREATE TABLE IF NOT EXISTS meta (
    key TEXT PRIMARY KEY,
    value TEXT
  );
`);

// Function to get current meta
function getMeta() {
  const row = db.prepare(`SELECT value FROM meta WHERE key = 'info'`).get();
  return row ? JSON.parse(row.value) : null;
}

function parseCsvBuffer(buffer) {
    return new Promise((resolve, reject) => {
        const rows = [];
        const readable = new Readable();
        readable.push(buffer);
        readable.push(null);
        readable
            .pipe(csv())
            .on('data', row  => rows.push(row))
            .on('end',  ()   => resolve(rows))
            .on('error', reject);
    });
}

// ── Routes ────────────────────────────────────────────────────────────────────

app.get('/api/meta', (req, res) => {
    res.set('Cache-Control', 'no-store');
    const meta = getMeta();
    if (meta) res.json({ loaded: true, ...meta });
    else      res.json({ loaded: false });
});

app.get('/api/search', (req, res) => {
    res.set('Cache-Control', 'no-store');
    const query = req.query.q;
    if (!query || query.trim().length < 1) return res.json([]);
    
    const meta = getMeta();
    if (!meta) return res.json([]); 

    try {
        const prefix = query.trim() + '%';
        // Flat Table Search
        const stmt = db.prepare(`
            SELECT L_id AS "id", City AS "primary", State AS "secondary"
            FROM locations
            WHERE City LIKE ?
            LIMIT 20
        `);
        const results = stmt.all(prefix);
        res.json(results);
    } catch (err) {
        if (err.message.includes('no such table')) {
            return res.json([]);
        }
        console.error('Search error:', err);
        res.status(500).json({ error: 'Internal error' });
    }
});

app.post('/api/upload', upload.single('file'), async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

    try {
        let rows = [];
        if (req.file.originalname.toLowerCase().endsWith('.json')) {
            rows = JSON.parse(req.file.buffer.toString());
        } else {
            rows = await parseCsvBuffer(req.file.buffer);
        }

        if (rows.length === 0) return res.status(400).json({ error: 'File has no data rows' });

        const headers = Object.keys(rows[0]);

        console.log(`\n--- Starting FLAT pipeline ---`);
        console.log(`Total rows to process: ${rows.length}`);

        // 2. Cache in SQLite
        console.log(`\n⏳ Caching into SQLite...`);
        let sqliteIngestedCount = 0;

        const ingest = db.transaction((rows) => {
            db.exec(`DROP TABLE IF EXISTS locations;`);
            
            db.exec(`
                CREATE TABLE locations (
                    L_id INTEGER,
                    City TEXT,
                    State TEXT,
                    PRIMARY KEY(City, State)
                ) WITHOUT ROWID;
            `);

            const insertMain = db.prepare(`
                INSERT OR IGNORE INTO locations (L_id, City, State) 
                VALUES (?, ?, ?)
            `);

            for (const row of rows) {
                // Ensure the CSV has L_id, City, and State. If not, generate dummy
                const lid = row['L_id'] || Math.floor(Math.random() * 10000);
                const city = row['City'] || row['primary_val'] || 'Unknown';
                const state = row['State'] || row['secondary_val'] || 'Unknown';

                insertMain.run(lid, city, state);
                sqliteIngestedCount++;
            }

            const metaObj = { searchKey: 'City', headers: ['L_id', 'City', 'State'], rows: sqliteIngestedCount };
            db.prepare(`INSERT OR REPLACE INTO meta (key, value) VALUES ('info', ?)`).run(JSON.stringify(metaObj));
        });

        ingest(rows);
        db.pragma('wal_checkpoint(TRUNCATE)');

        console.log(`✅ SQLite caching complete: Cached ${sqliteIngestedCount} rows.`);

        res.json({ success: true, rows: sqliteIngestedCount, neo4jRows: 0, cachedRows: sqliteIngestedCount, searchKey: 'City', headers });

    } catch (err) {
        console.error('Upload error:', err);
        res.status(500).json({ error: 'Failed to process file: ' + err.message });
    }
});

app.post('/api/sync', async (req, res) => {
    res.json({ success: true, syncedRows: 0 }); // Neo4j disabled for flat benchmark
});

app.post('/api/reset', async (req, res) => {
    try {
        db.exec(`DROP TABLE IF EXISTS locations;`);
        db.exec(`DELETE FROM meta WHERE key = 'info';`);
        console.log('Database cleared.');
        res.json({ success: true });
    } catch (err) {
        console.error('Reset error:', err);
        res.status(500).json({ error: 'Reset failed' });
    }
});

// ── Shutdown ──────────────────────────────────────────────────────────────────
const server = app.listen(port, () => {
    console.log(`Server listening at http://localhost:${port}`);
});

server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
        console.error(`\n❌ Port ${port} is already in use.`);
        process.exit(1);
    }
});

let isShuttingDown = false;
const gracefulShutdown = () => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    console.log('\nShutting down gracefully...');
    
    setTimeout(() => {
        console.error('Could not close connections in time, forcing shutdown');
        process.exit(1);
    }, 1000).unref();

    if (server.closeAllConnections) server.closeAllConnections();

    server.close(() => {
        console.log('HTTP server closed.');
        try {
            db.close();
            console.log('SQLite database closed.');
        } catch (err) {}
        process.exit(0);
    });
};

process.on('SIGINT', gracefulShutdown);
process.on('SIGTERM', gracefulShutdown);
process.on('SIGUSR2', gracefulShutdown);
