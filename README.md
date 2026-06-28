# Tech Stack & Pipeline Documentation
## Search Hint SQLite Project

---

## 📋 Table of Contents
1. [Tech Stack Overview](#tech-stack-overview)
2. [Architecture](#architecture)
3. [Backend Pipeline](#backend-pipeline)
4. [Frontend Pipeline](#frontend-pipeline)
5. [Data Flow](#data-flow)
6. [Tools & Dependencies Explained](#tools--dependencies-explained)

---

## 🛠️ Tech Stack Overview

### Backend
- **Runtime**: Node.js (JavaScript runtime)
- **Framework**: Express.js (Web server framework)
- **Database**: SQLite3 with better-sqlite3
- **File Upload**: multer
- **CSV Processing**: csv-parser
- **CORS**: cors

### Frontend
- **Build Tool**: Vite
- **Languages**: HTML, CSS, JavaScript (Vanilla JS)
- **UI Enhancement**: Spline (3D background)
- **Styling**: Custom CSS

### Database
- **Type**: SQLite (File-based relational database)
- **Storage**: `search_data.db` (single portable file)

---

## 🏗️ Architecture

The project follows a **Client-Server Architecture** with three main components:

```
┌─────────────────────────────────────────────────────────────┐
│                     Frontend (Vite)                         │
│              (HTML, CSS, JavaScript)                        │
│  • Search Input with Auto-complete Suggestions             │
│  • CSV File Upload Interface                               │
│  • 3D Spline Background Animation                          │
└──────────────────────┬──────────────────────────────────────┘
                       │
                       │ HTTP Requests (CORS)
                       │
┌──────────────────────▼──────────────────────────────────────┐
│                Backend (Express.js)                         │
│              (Node.js Server on Port 3000)                  │
│  • API Routes (/api/upload, /api/search, /api/meta)       │
│  • CSV Processing & Parsing                                │
│  • Database Query Operations                               │
└──────────────────────┬──────────────────────────────────────┘
                       │
                       │ Database Operations
                       │
┌──────────────────────▼──────────────────────────────────────┐
│          Database (SQLite3 - search_data.db)               │
│  • Meta Table: CSV metadata (filename, row count, etc.)    │
│  • Search_data Table: Indexed search entries               │
└─────────────────────────────────────────────────────────────┘
```

---

## 🔄 Backend Pipeline

### 1. **Server Initialization** (`server.js`)

```javascript
const express = require('express');
const app = express();
const port = 3000;

app.use(cors());
```

- Express.js sets up an HTTP server on **port 3000**
- CORS (Cross-Origin Resource Sharing) enabled to allow frontend requests from different origins
- Server listens for incoming HTTP requests

### 2. **Database Setup**

```javascript
const Database = require('better-sqlite3');
const db = new Database('search_data.db');

db.exec(`
  CREATE TABLE IF NOT EXISTS meta (
    key TEXT PRIMARY KEY,
    value TEXT
  );
`);
```

**What happens:**
- SQLite database is created or connected at `search_data.db`
- `meta` table stores information about uploaded CSVs (filename, number of rows, column names, etc.)
- Tables are created with `CREATE TABLE IF NOT EXISTS` to prevent errors on repeated runs

### 3. **File Upload Handler** (`POST /api/upload`)

**Request Flow:**
```
User selects CSV → Browser sends file via multipart/form-data
                   ↓
       Multer receives file in memory
                   ↓
       CSV parsed using csv-parser
                   ↓
       Data validated and search key detected
                   ↓
       Data inserted into search_data table
                   ↓
       Metadata stored in meta table
                   ↓
       Response sent to frontend
```

**Key Components:**

**a) Multer - File Handling:**
```javascript
const upload = multer({ storage: multer.memoryStorage() });

app.post('/api/upload', upload.single('csv'), async (req, res) => {
  // File is available in req.file as Buffer
});
```
- `memoryStorage()`: Keeps uploaded file in RAM (not disk), making it fast but temporary
- `upload.single('csv')`: Accepts only one file with field name 'csv'
- `req.file`: Contains the file buffer, original name, mimetype, and size

**b) CSV Parser - Converting Buffer to Rows:**
```javascript
const csv = require('csv-parser');
const { Readable } = require('stream');

function parseCsvBuffer(buffer) {
    return new Promise((resolve, reject) => {
        const rows = [];
        const readable = new Readable();
        readable.push(buffer);
        readable.push(null);
        readable
            .pipe(csv())
            .on('data', row => rows.push(row))
            .on('end', () => resolve(rows))
            .on('error', reject);
    });
}
```
- Converts Buffer to a Readable stream
- Pipes it through csv-parser which emits each row as an object
- Collects all rows into an array and returns them as a Promise

**c) Search Key Detection:**
```javascript
const PREFERRED_KEYS = [
    'location', 'name', 'city', 'title', 'place',
    'label', 'product', 'item', 'term', 'keyword'
];

function detectSearchKey(headers) {
    return headers.find(h => PREFERRED_KEYS.includes(h.toLowerCase())) 
           || headers[0];
}
```
- Looks at CSV column headers
- Intelligently picks the most relevant column for searching (e.g., "city" over "id")
- Falls back to first column if no preferred key found

**d) Database Insertion:**
```javascript
// Data stored in search_data table with indexed columns for fast prefix search
const insertStmt = db.prepare(`
    INSERT INTO search_data (primary_val, secondary_val, lower_primary)
    VALUES (?, ?, ?)
`);
```
- Creates indexed columns for fast searching
- `lower_primary`: Stores lowercase version of search key for case-insensitive searching
- Index allows prefix search with LIKE operator to be fast (O(log n) instead of O(n))

### 4. **Search Handler** (`GET /api/search`)

**Request Flow:**
```
User types query in input → Frontend sends GET request with ?q=query
                           ↓
           Backend extracts query parameter
                           ↓
           Validates query is not empty
                           ↓
           Checks if CSV data exists in database
                           ↓
           Executes SQL query with prefix search
                           ↓
           Returns results (max 20) with primary and secondary values
                           ↓
           Frontend displays as autocomplete suggestions
```

**Query Logic:**
```javascript
app.get('/api/search', (req, res) => {
    const query = req.query.q;
    if (!query || query.trim().length < 1) return res.json([]);
    
    const prefix = query.toLowerCase().trim() + '%';
    const stmt = db.prepare(`
        SELECT primary_val AS "primary", secondary_val AS "secondary"
        FROM search_data 
        WHERE lower_primary LIKE ? 
        GROUP BY lower_primary
        LIMIT 20
    `);
    const results = stmt.all(prefix);
    res.json(results);
});
```

**Query Explanation:**
- `LIKE ?` with prefix `'query%'`: Matches any row starting with the query (prefix search)
- `GROUP BY lower_primary`: Removes duplicate suggestions
- `LIMIT 20`: Returns at most 20 results (prevents overwhelming the UI)
- `prepared statement`: Protects against SQL injection attacks

---

## 🎨 Frontend Pipeline

### 1. **Build Process (Vite)**

```json
{
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview"
  }
}
```

- **`npm run dev`**: Starts Vite dev server with hot module replacement (HMR) for live reloading
- **`npm run build`**: Bundles and optimizes assets for production
- **`npm run preview`**: Tests production build locally

### 2. **HTML Structure** (`index.html`)

```html
<!-- 3D Spline Background -->
<div class="spline-background">
  <iframe src="https://my.spline.design/..." frameborder="0"></iframe>
</div>

<!-- Search Interface -->
<div class="search-container">
  <h1>Search Any City</h1>
  <div class="search-box">
    <!-- Ghost hint (sits behind input) -->
    <div id="searchHint" class="search-hint"></div>
    
    <!-- Main input field -->
    <input type="text" id="searchInput" placeholder="Upload a CSV file..." />
    
    <!-- Upload button -->
    <button class="upload-btn" id="uploadBtn">Upload CSV</button>
    <input type="file" id="csvFileInput" accept=".csv" />
  </div>
</div>
```

**Key Elements:**
- **Spline Background**: 3D animated background loaded from iframe for visual appeal
- **Search Hint**: Ghost text that appears ahead of typing (predictive text)
- **Search Input**: Main input field where users type queries
- **Upload Button**: Triggers file picker to upload CSV files

### 3. **JavaScript Logic** (`main.js`)

#### **Typing Animation on Page Load**

```javascript
function startTypingAnimation() {
  // Animates the placeholder text "Upload a CSV file..."
  // Types out 1 char/90ms, holds for 2.2s, then erases
  // Pauses when user focuses input
}
```

- Creates an engaging UI by animating the placeholder text
- Stops when user clicks on the input
- Encourages user to upload CSV file

#### **Input Event Listener with Debouncing**

```javascript
searchInput.addEventListener('input', (e) => {
  const query = e.target.value.trim();
  
  if (debounceTimeout) clearTimeout(debounceTimeout);
  
  if (query.length === 0) {
    hideSuggestions();
    clearHint();
    return;
  }
  
  loader.classList.add('visible'); // Show loading spinner
  
  debounceTimeout = setTimeout(() => {
    fetchSuggestions(query);
  }, 200); // Wait 200ms before fetching
});
```

**Why Debouncing?**
- User types "Delhi" → d, de, del, delh, delhi
- Without debouncing: 5 API requests
- With debouncing: 1 API request (waits 200ms after user stops typing)
- Reduces server load significantly

#### **Fetching Suggestions from Backend**

```javascript
async function fetchSuggestions(query) {
  try {
    const response = await fetch(
      `http://localhost:3000/api/search?q=${encodeURIComponent(query)}`
    );
    const suggestions = await response.json();
    displaySuggestions(suggestions);
    loader.classList.remove('visible');
  } catch (error) {
    console.error('Error fetching suggestions:', error);
  }
}
```

- Makes HTTP GET request to backend with query parameter
- Receives JSON array of suggestions
- Hides loading spinner and displays results

#### **Keyboard Navigation**

```javascript
searchInput.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') {
    // Move focus down in suggestions list
  } else if (e.key === 'ArrowUp') {
    // Move focus up in suggestions list
  } else if (e.key === 'Enter') {
    // Select currently focused suggestion
  } else if (e.key === 'Escape') {
    // Close suggestions and clear hint
  }
});
```

- Allows users to navigate suggestions without mouse
- ArrowDown/Up: Move through list
- Enter: Select suggestion
- Escape: Close dropdown

#### **CSV Upload Handler**

```javascript
uploadBtn.addEventListener('click', () => {
  csvFileInput.click(); // Trigger file picker
});

csvFileInput.addEventListener('change', async (e) => {
  const file = e.target.files[0];
  
  const formData = new FormData();
  formData.append('csv', file);
  
  try {
    const response = await fetch('http://localhost:3000/api/upload', {
      method: 'POST',
      body: formData
    });
    
    const result = await response.json();
    fileUploaded = true;
    stopTypingAnimation(`Searching in: ${result.filename}`);
  } catch (error) {
    console.error('Upload failed:', error);
  }
});
```

**Flow:**
1. User clicks upload button
2. File picker opens (hidden input triggered)
3. User selects CSV file
4. FormData created with file
5. POST request sent to `/api/upload` with multipart/form-data
6. Backend processes and stores data
7. Placeholder text changes to show loaded file

---

## 🔀 Data Flow (Complete Example)

### Scenario: User uploads CSV and searches for "Delhi"

```
STEP 1: USER UPLOADS CSV
┌────────────────────────────────────────────────────────────┐
│ Frontend: User clicks Upload → selects cities.csv          │
│           Contains columns: [city_name, population, state] │
└───────────────┬────────────────────────────────────────────┘
                │
┌───────────────▼────────────────────────────────────────────┐
│ Browser: Creates FormData with file                        │
│          Sends POST request to /api/upload                 │
└───────────────┬────────────────────────────────────────────┘
                │
┌───────────────▼────────────────────────────────────────────┐
│ Backend (Multer): Receives file in memory                  │
│                   req.file.buffer contains CSV bytes       │
└───────────────┬────────────────────────────────────────────┘
                │
┌───────────────▼────────────────────────────────────────────┐
│ CSV Parser: Converts buffer to readable stream             │
│             Emits data events for each row                 │
│             Returns array:                                 │
│             [                                              │
│               {city_name: "Delhi", population: "32941000"} │
│               {city_name: "Mumbai", population: "21356000"}│
│               ...                                          │
│             ]                                              │
└───────────────┬────────────────────────────────────────────┘
                │
┌───────────────▼────────────────────────────────────────────┐
│ Backend: Detects search key = "city_name" (from PREFERRED) │
│          Creates/recreates search_data table               │
│          Inserts 1000+ rows with:                          │
│            - primary_val: "Delhi"                          │
│            - secondary_val: "32941000"                     │
│            - lower_primary: "delhi"                        │
│          Updates meta table with upload info               │
└───────────────┬────────────────────────────────────────────┘
                │
┌───────────────▼────────────────────────────────────────────┐
│ SQLite: Data indexed on lower_primary column               │
│         Ready for fast prefix searches                     │
└───────────────┬────────────────────────────────────────────┘
                │
┌───────────────▼────────────────────────────────────────────┐
│ Frontend: Receives success response                        │
│           Updates placeholder to "Searching in: cities.csv"│
└────────────────────────────────────────────────────────────┘


STEP 2: USER SEARCHES FOR "DELHI"
┌────────────────────────────────────────────────────────────┐
│ Frontend: User types "D" in input field                    │
│           Event listener fires, shows loader               │
│           Debounce timer starts (200ms)                    │
└───────────────┬────────────────────────────────────────────┘
                │ (user continues typing)
                │
┌───────────────▼────────────────────────────────────────────┐
│ Frontend: User types "e", debounce timer resets            │
│           (200ms countdown starts over)                    │
└───────────────┬────────────────────────────────────────────┘
                │ (user types quickly)
                │
┌───────────────▼────────────────────────────────────────────┐
│ Frontend: User types "l", then "h", then "i" (now "Delhi") │
│           User stops typing, debounce waits 200ms          │
│           Timer expires → triggers fetchSuggestions()      │
└───────────────┬────────────────────────────────────────────┘
                │
┌───────────────▼────────────────────────────────────────────┐
│ Frontend: Sends GET request to /api/search?q=delhi         │
│           URL encoded: /api/search?q=Delhi                 │
└───────────────┬────────────────────────────────────────────┘
                │
┌───────────────▼────────────────────────────────────────────┐
│ Backend: Receives query parameter q = "delhi"              │
│          Converts to lowercase and adds '%'                │
│          Constructs SQL query with LIKE 'delhi%'           │
└───────────────┬────────────────────────────────────────────┘
                │
┌───────────────▼────────────────────────────────────────────┐
│ SQLite: Searches indexed lower_primary column              │
│         Finds all rows starting with "delhi"               │
│         (Example: "delhi", "delhi NCR", "delhi south"...)  │
│         Groups by lower_primary (removes duplicates)       │
│         Returns first 20 results                           │
└───────────────┬────────────────────────────────────────────┘
                │
┌───────────────▼────────────────────────────────────────────┐
│ Backend: Formats results as JSON                           │
│          [                                                 │
│            {primary: "Delhi", secondary: "32941000"},      │
│            {primary: "Delhi NCR", secondary: "population"} │
│            ...                                             │
│          ]                                                 │
└───────────────┬────────────────────────────────────────────┘
                │
┌───────────────▼────────────────────────────────────────────┐
│ Frontend: Receives JSON response                           │
│           Hides loader spinner                             │
│           Generates HTML for each suggestion               │
│           Displays as dropdown list below input             │
│           User sees autocomplete suggestions               │
└────────────────────────────────────────────────────────────┘
```

---

## 🔧 Tools & Dependencies Explained

### **Backend Dependencies**

#### 1. **Express.js** (`express@5.2.1`)
```javascript
const express = require('express');
const app = express();
const port = 3000;
app.listen(port, () => console.log(`Server running on port ${port}`));
```

**What it does:**
- Lightweight Node.js web framework
- Handles HTTP routing (GET, POST, etc.)
- Manages requests and responses
- Provides middleware support

**Used in this project:**
- `app.post('/api/upload', ...)`: Handles CSV file uploads
- `app.get('/api/search', ...)`: Handles search queries
- `app.get('/api/meta', ...)`: Returns loaded CSV metadata

---

#### 2. **Better-SQLite3** (`better-sqlite3@12.11.1`)
```javascript
const Database = require('better-sqlite3');
const db = new Database('search_data.db');

const rows = db.prepare('SELECT * FROM search_data LIMIT 10').all();
```

**What it does:**
- Synchronous SQLite library (better performance than async alternatives)
- Creates/manages local SQLite databases
- Executes SQL queries
- Creates indexes for fast searching

**Used in this project:**
- Creates `search_data.db` file in project root
- Stores CSV data in indexed tables
- Executes prefix search queries (case-insensitive)
- Caches prepared statements for performance

**Why better-sqlite3?**
- **Synchronous**: Simpler code, easier to understand
- **Performance**: Much faster than async alternatives
- **Reliability**: Safer for concurrent operations
- **Portability**: Single `.db` file can be shared or emailed

---

#### 3. **Multer** (`multer@2.2.0`)
```javascript
const multer = require('multer');
const upload = multer({ storage: multer.memoryStorage() });

app.post('/api/upload', upload.single('csv'), (req, res) => {
  console.log(req.file.buffer); // CSV file as Buffer
});
```

**What it does:**
- Middleware for handling file uploads in Express
- Can store files to disk or memory
- Parses multipart/form-data requests
- Validates file size and type

**Used in this project:**
- `memoryStorage()`: Keeps uploaded CSV in RAM (fast, temporary)
- `upload.single('csv')`: Accepts one file with field name 'csv'
- `req.file`: Contains file buffer, size, mimetype, original filename

**Why memoryStorage()?**
- **Fast**: No disk I/O operations
- **Temporary**: File disappears when server resets (intended behavior)
- **Simple**: No cleanup needed
- **Trade-off**: Limited by available RAM

---

#### 4. **csv-parser** (`csv-parser@3.2.1`)
```javascript
const csv = require('csv-parser');
const readable = fs.createReadStream('data.csv');

readable.pipe(csv())
  .on('data', (row) => console.log(row))
  .on('end', () => console.log('Done'));
```

**What it does:**
- Converts CSV files to JavaScript objects
- Uses Node.js streams for memory efficiency
- Automatically parses headers as column names
- Handles different delimiters

**Used in this project:**
- Parses CSV buffer into array of objects
- Each row becomes an object: `{city: "Delhi", population: "32941000"}`
- Emits 'data' event for each row
- Emits 'end' event when parsing complete

**Example parsing:**
```
CSV Input:
city,population,state
Delhi,32941000,Delhi
Mumbai,21356000,Maharashtra

Parsed Output:
[
  {city: "Delhi", population: "32941000", state: "Delhi"},
  {city: "Mumbai", population: "21356000", state: "Maharashtra"}
]
```

---

#### 5. **CORS** (`cors@2.8.6`)
```javascript
const cors = require('cors');
app.use(cors());
```

**What it does:**
- Enables Cross-Origin Resource Sharing
- Allows frontend on different port to request backend
- Adds necessary HTTP headers to responses

**Why needed?**
- Frontend runs on `localhost:5173` (Vite dev server)
- Backend runs on `localhost:3000`
- Browsers block cross-origin requests by default
- CORS middleware adds `Access-Control-Allow-Origin: *` headers

**Without CORS:**
```
Frontend on :5173 → Backend on :3000
Error: CORS policy: No 'Access-Control-Allow-Origin' header
```

**With CORS:**
```
Frontend on :5173 → Backend on :3000 (✓ Works!)
```

---

### **Frontend Dependencies**

#### **Vite** (`vite@8.0.12`)
```json
{
  "devDependencies": {
    "vite": "^8.0.12"
  },
  "scripts": {
    "dev": "vite",
    "build": "vite build"
  }
}
```

**What it does:**
- Modern frontend build tool
- Hot Module Replacement (HMR) for live reloading
- Fast bundling with Rollup
- Optimizes code for production

**Used in this project:**
- `npm run dev`: Starts dev server with live reload
- `npm run build`: Optimizes HTML/CSS/JS for production
- Serves static files from `frontend/` directory

**Vite vs Webpack:**
| Feature | Webpack | Vite |
|---------|---------|------|
| Bundle Speed | Slower | 10-100x faster |
| Dev Server Start | Slow | Instant |
| HMR | Good | Excellent |
| Learning Curve | Steep | Gentle |

---

### **Database Structure**

#### **Meta Table**
```sql
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT
);
```

**Stores:**
```json
{
  "key": "info",
  "value": "{\"filename\": \"cities.csv\", \"rows\": 5000, \"columns\": [\"city\", \"population\"]}"
}
```

**Purpose:**
- Tracks uploaded CSV metadata
- Remembers which file is currently loaded
- Stores column names and row counts

---

#### **Search_data Table**
```sql
CREATE TABLE IF NOT EXISTS search_data (
  primary_val TEXT,
  secondary_val TEXT,
  lower_primary TEXT INDEXED
);
```

**Example Data:**
| primary_val | secondary_val | lower_primary |
|------------|---------------|---------------|
| Delhi | 32941000 | delhi |
| Bangalore | 8520000 | bangalore |
| Mumbai | 21356000 | mumbai |

**Why three columns?**
- `primary_val`: Original value (with proper case)
- `secondary_val`: Additional info (population, etc.)
- `lower_primary`: Indexed lowercase for case-insensitive search

**Index Performance:**
```
Search "delhi" without index: 5000 rows scanned = 5000ms
Search "delhi" with index: ~20 rows checked = 5ms
```

---

## 🚀 Complete Request/Response Examples

### **Upload Request**
```http
POST /api/upload HTTP/1.1
Host: localhost:3000
Content-Type: multipart/form-data; boundary=----WebKitFormBoundary

------WebKitFormBoundary
Content-Disposition: form-data; name="csv"; filename="cities.csv"
Content-Type: text/csv

city,population
Delhi,32941000
Mumbai,21356000
------WebKitFormBoundary--
```

**Response:**
```json
{
  "loaded": true,
  "filename": "cities.csv",
  "rows": 2,
  "searchKey": "city"
}
```

---

### **Search Request**
```http
GET /api/search?q=delhi HTTP/1.1
Host: localhost:3000
```

**Response:**
```json
[
  {
    "primary": "Delhi",
    "secondary": "32941000"
  },
  {
    "primary": "Delhi NCR",
    "secondary": "..."
  }
]
```

---

### **Meta Request**
```http
GET /api/meta HTTP/1.1
Host: localhost:3000
```

**Response (CSV loaded):**
```json
{
  "loaded": true,
  "filename": "cities.csv",
  "rows": 5000,
  "searchKey": "city"
}
```

**Response (No CSV loaded):**
```json
{
  "loaded": false
}
```

---

## 🔄 Development Workflow

### **Starting the Project**

**Terminal 1: Start Backend**
```bash
cd /path/to/Search_Hint_SQLite
node server.js
# Output: Server running on port 3000
```

**Terminal 2: Start Frontend**
```bash
cd /path/to/Search_Hint_SQLite/frontend
npm run dev
# Output: Local: http://localhost:5173/
```

**Terminal 3: View Database** (Optional)
```bash
# Using SQLite CLI
sqlite3 search_data.db

# View schema
.schema

# Query data
SELECT * FROM search_data LIMIT 5;
```

---

### **Building for Production**

**Frontend Build:**
```bash
cd frontend
npm run build
# Creates optimized files in frontend/dist/
```

**Deployment Considerations:**
- Backend: Deploy Node.js app (e.g., Heroku, AWS, DigitalOcean)
- Frontend: Deploy to CDN or static hosting (e.g., Vercel, Netlify)
- Database: SQLite file travels with Node app or store on cloud storage
- Update frontend API endpoint from `localhost:3000` to production URL

---

## 📊 Performance Optimizations

### **Backend**
1. **Indexed Search**: O(log n) vs O(n) with 5000+ rows
2. **Debouncing**: Reduces API calls by ~80%
3. **SQL Prepared Statements**: Prevent SQL injection, cache query plans
4. **Limit Results**: Max 20 results prevent UI slowdown
5. **Memory Storage**: Upload to RAM instead of disk I/O

### **Frontend**
1. **Debouncing**: Wait 200ms after user stops typing
2. **Keyboard Navigation**: User navigates without re-fetching
3. **CSS Animations**: GPU-accelerated for smooth UI
4. **Lazy Loading**: Spline 3D background in iframe (doesn't block main thread)

---

## 🐛 Error Handling

### **Backend Error Scenarios**

**1. No CSV Uploaded**
```javascript
if (!meta) return res.json([]);
// Returns empty array instead of error
```

**2. CSV Parsing Failure**
```javascript
.on('error', reject)
// Promise rejects, caught and returned as error response
```

**3. Missing Table**
```javascript
if (err.message.includes('no such table')) {
  return res.json([]);
}
```

**4. No File Uploaded**
```javascript
if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
```

### **Frontend Error Handling**

**1. Network Error**
```javascript
catch (error) {
  console.error('Error fetching suggestions:', error);
  // Silently fails, no suggestions shown
}
```

**2. Upload Failure**
```javascript
catch (error) {
  console.error('Upload failed:', error);
  // Upload button remains clickable for retry
}
```

---

## 📚 Summary

| Component | Technology | Purpose |
|-----------|-----------|---------|
| **Server** | Express.js | Handle HTTP routes, business logic |
| **Database** | SQLite3 | Store and query CSV data |
| **File Upload** | Multer | Receive CSV files |
| **CSV Parsing** | csv-parser | Convert CSV to objects |
| **Frontend Build** | Vite | Bundle and optimize code |
| **CORS** | cors | Allow cross-origin requests |
| **UI** | HTML/CSS/JS | Search interface, animations |

This architecture creates a lightweight, portable, fast search application with minimal dependencies and maximum performance!
