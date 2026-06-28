const searchInput     = document.getElementById('searchInput');
const suggestionsList  = document.getElementById('suggestionsList');
const loader          = document.getElementById('loader');
const searchHint      = document.getElementById('searchHint');

let debounceTimeout   = null;
let currentFocus      = -1;
let currentHintValue  = '';
let fileUploaded      = false; // tracks whether a CSV is currently active

// ── Typing animation placeholder ──────────────────────────────────────────────
const TYPING_TEXT = 'Upload a CSV or JSON file...';
let typingInterval = null;
let typingIndex    = 0;
let typingErasing  = false;
let typingPause    = 0;

function startTypingAnimation() {
  stopTypingAnimation();
  typingIndex   = 0;
  typingErasing = false;
  typingPause   = 0;
  searchInput.placeholder = '';

  typingInterval = setInterval(() => {
    // Pause when the user is focused on the input
    if (document.activeElement === searchInput) return;

    if (typingPause > 0) { typingPause--; return; }

    if (!typingErasing) {
      typingIndex++;
      searchInput.placeholder = TYPING_TEXT.substring(0, typingIndex);
      if (typingIndex >= TYPING_TEXT.length) {
        typingErasing = true;
        typingPause   = 22; // ~2.2 s hold at full text
      }
    } else {
      typingIndex--;
      searchInput.placeholder = TYPING_TEXT.substring(0, typingIndex);
      if (typingIndex <= 0) {
        typingErasing = false;
        typingPause   = 6; // ~0.6 s pause before re-typing
      }
    }
  }, 90);
}

function stopTypingAnimation(newPlaceholder = '') {
  if (typingInterval) { clearInterval(typingInterval); typingInterval = null; }
  if (newPlaceholder) searchInput.placeholder = newPlaceholder;
}

// ── Clear server data on every page load so there's a fresh start ─────────────
(async function resetOnLoad() {
  try {
    await fetch('/api/reset', { method: 'POST' });
  } catch (_) { /* server might not be running */ }
  startTypingAnimation();
})();

// ── Input handler ─────────────────────────────────────────────────────────────
searchInput.addEventListener('input', (e) => {
  const query = e.target.value.trim();

  if (debounceTimeout) clearTimeout(debounceTimeout);

  if (query.length === 0) {
    hideSuggestions();
    clearHint();
    return;
  }

  loader.classList.add('visible');

  debounceTimeout = setTimeout(() => {
    fetchSuggestions(query);
  }, 200);
});

// ── Keyboard navigation ───────────────────────────────────────────────────────
searchInput.addEventListener('keydown', (e) => {
  const items = suggestionsList.getElementsByClassName('suggestion-item');

  if (e.key === 'ArrowDown') {
    e.preventDefault();
    currentFocus++;
    addActive(items);
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    currentFocus--;
    addActive(items);
  } else if (e.key === 'Enter') {
    e.preventDefault();
    if (currentFocus > -1 && items[currentFocus]) items[currentFocus].click();
  } else if (e.key === 'Escape') {
    hideSuggestions();
    clearHint();
  } else if (
    e.key === 'Tab' ||
    (e.key === 'ArrowRight' && searchInput.selectionStart === searchInput.value.length)
  ) {
    if (currentHintValue && searchInput.value.length > 0) {
      e.preventDefault();
      acceptHint();
    }
  }
});

function addActive(items) {
  if (!items) return;
  removeActive(items);
  if (currentFocus >= items.length) currentFocus = 0;
  if (currentFocus < 0)             currentFocus = items.length - 1;
  items[currentFocus].classList.add('active');
  items[currentFocus].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function removeActive(items) {
  for (let i = 0; i < items.length; i++) items[i].classList.remove('active');
}

// ── Inline ghost hint ─────────────────────────────────────────────────────────
function updateHint(fullWord) {
  const typed = searchInput.value;
  if (!fullWord || !typed || !fullWord.toLowerCase().startsWith(typed.toLowerCase())) {
    clearHint(); return;
  }
  const completion = fullWord.substring(typed.length);
  if (!completion) { clearHint(); return; }

  currentHintValue = fullWord;
  searchHint.innerHTML =
    `<span class="hint-typed">${escapeHtml(typed)}</span>` +
    `<span class="hint-completion">${escapeHtml(completion)}</span>`;
}

function clearHint() {
  currentHintValue = '';
  searchHint.innerHTML = '';
}

function acceptHint() {
  if (!currentHintValue) return;
  searchInput.value = currentHintValue;
  clearHint();
  hideSuggestions();
  searchInput.setSelectionRange(searchInput.value.length, searchInput.value.length);
}

function escapeHtml(str) {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// ── Search ────────────────────────────────────────────────────────────────────
async function fetchSuggestions(query) {
  try {
    const response = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
    const data = await response.json();
    loader.classList.remove('visible');
    renderSuggestions(data, query);
  } catch (error) {
    console.error('Error fetching suggestions:', error);
    loader.classList.remove('visible');
  }
}

function renderSuggestions(data, query) {
  suggestionsList.innerHTML = '';
  currentFocus = -1;

  if (data.length === 0) {
    // Different message depending on whether a CSV is loaded
    const msg = fileUploaded
      ? 'No results found'
      : '⚠ No file uploaded — click ↑ to upload a CSV or JSON';
    suggestionsList.innerHTML = `<div class="no-results">${msg}</div>`;
    clearHint();
    showSuggestions();
    return;
  }

  data.forEach((item) => {
    const li = document.createElement('li');
    li.className = 'suggestion-item';

    const primaryVal = item.primary || '';
    const matchIndex = primaryVal.toLowerCase().indexOf(query.toLowerCase());

    let highlighted = primaryVal;
    if (matchIndex !== -1) {
      highlighted =
        primaryVal.substring(0, matchIndex) +
        `<span class="city-highlight">${primaryVal.substring(matchIndex, matchIndex + query.length)}</span>` +
        primaryVal.substring(matchIndex + query.length);
    }

    li.innerHTML = `
      <div class="city-info">
        <div class="city-name">${highlighted}</div>
        ${item.secondary ? `<div class="city-details">${item.secondary}</div>` : ''}
      </div>
    `;

    li.addEventListener('click', () => {
      searchInput.value = primaryVal;
      clearHint();
      hideSuggestions();
    });

    suggestionsList.appendChild(li);
  });

  if (data.length > 0) updateHint(data[0].primary || '');
  showSuggestions();
}

function showSuggestions() { suggestionsList.classList.remove('hidden'); }
function hideSuggestions() { suggestionsList.classList.add('hidden'); }

document.addEventListener('click', (e) => {
  if (!searchInput.contains(e.target) && !suggestionsList.contains(e.target)) hideSuggestions();
});

searchInput.addEventListener('focus', () => {
  if (searchInput.value.trim().length > 0 && suggestionsList.children.length > 0) showSuggestions();
});

// ── Custom fake caret ─────────────────────────────────────────────────────────
const fakeCaret   = document.getElementById('fake-caret');
const measureSpan = document.getElementById('measure-span');

function updateFakeCaret() {
  if (!fakeCaret || !measureSpan || document.activeElement !== searchInput) return;
  const textBeforeCaret = searchInput.value.substring(0, searchInput.selectionStart);
  measureSpan.textContent = textBeforeCaret.replace(/ /g, '\u00a0');

  const style      = window.getComputedStyle(searchInput);
  const paddingLeft = parseFloat(style.paddingLeft);
  const scrollLeft  = searchInput.scrollLeft;
  const caretLeft   = paddingLeft + measureSpan.offsetWidth - scrollLeft;
  const rightBound  = searchInput.offsetWidth - parseFloat(style.paddingRight);

  fakeCaret.style.visibility = (caretLeft < paddingLeft - 2 || caretLeft > rightBound) ? 'hidden' : 'visible';
  fakeCaret.style.left = `${caretLeft}px`;
}

searchInput.addEventListener('input',  updateFakeCaret);
searchInput.addEventListener('keyup',  updateFakeCaret);
searchInput.addEventListener('click',  updateFakeCaret);
searchInput.addEventListener('scroll', updateFakeCaret);
searchInput.addEventListener('focus', () => {
  if (fakeCaret) fakeCaret.style.display = 'block';
  updateFakeCaret();
});
searchInput.addEventListener('blur', () => {
  if (fakeCaret) fakeCaret.style.display = 'none';
});

// ── Upload button ─────────────────────────────────────────────────────────────
const uploadBtn    = document.getElementById('uploadBtn');
const syncBtn      = document.getElementById('syncBtn');
const csvFileInput = document.getElementById('csvFileInput');
const csvStatus    = document.getElementById('csvStatus');

uploadBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  csvFileInput.click();
});

csvFileInput.addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  csvFileInput.value = '';

  uploadBtn.style.opacity = '0.6';
  uploadBtn.style.pointerEvents = 'none';
  showCsvStatus('⟳ Uploading & ingesting...');

  try {
    const formData = new FormData();
    formData.append('file', file);

    const res = await fetch('/api/upload', {
      method: 'POST',
      body: formData
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      showCsvStatus(`⚠ ${err.error || 'Upload failed'}`, true);
      return;
    }

    const result = await res.json();

    // Mark as uploaded, stop typing animation, set normal placeholder
    fileUploaded = true;
    stopTypingAnimation('Search...');
    uploadBtn.classList.add('csv-loaded');
    showCsvStatus(`✦ ${file.name} · ${result.rows.toLocaleString()} rows · searching on "${result.searchKey}"`);

    hideSuggestions();
    clearHint();
    if (searchInput.value.trim().length > 0) fetchSuggestions(searchInput.value.trim());

  } catch (err) {
    console.error('Upload error:', err);
    showCsvStatus('⚠ Could not reach server', true);
  } finally {
    uploadBtn.style.opacity = '';
    uploadBtn.style.pointerEvents = '';
  }
});

syncBtn.addEventListener('click', async (e) => {
  e.stopPropagation();
  
  syncBtn.style.opacity = '0.6';
  syncBtn.style.pointerEvents = 'none';
  showCsvStatus('⟳ Syncing from Neo4j...');

  try {
    const res = await fetch('/api/sync', {
      method: 'POST'
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      showCsvStatus(`⚠ ${err.error || 'Sync failed'}`, true);
      return;
    }

    const result = await res.json();
    
    // Mark as uploaded, stop typing animation, set normal placeholder
    fileUploaded = true;
    stopTypingAnimation('Search...');
    uploadBtn.classList.add('csv-loaded');
    showCsvStatus(`✦ Synced with Neo4j · ${result.syncedRows.toLocaleString()} rows in SQLite cache`);

    hideSuggestions();
    clearHint();
    if (searchInput.value.trim().length > 0) fetchSuggestions(searchInput.value.trim());

  } catch (err) {
    console.error('Sync error:', err);
    showCsvStatus('⚠ Could not reach server', true);
  } finally {
    syncBtn.style.opacity = '';
    syncBtn.style.pointerEvents = '';
  }
});

// ── Reset to no-file state ────────────────────────────────────────────────────
async function resetToEmpty() {
  try {
    await fetch('/api/reset', { method: 'POST' });
  } catch (_) {}

  fileUploaded = false;
  uploadBtn.classList.remove('csv-loaded');
  csvStatus.classList.add('hidden');
  hideSuggestions();
  clearHint();
  searchInput.value = '';
  startTypingAnimation();
}

// ── CSV status badge ──────────────────────────────────────────────────────────
function showCsvStatus(message, isError = false) {
  if (isError) {
    csvStatus.innerHTML = escapeHtml(message);
    csvStatus.style.background   = 'rgba(239,68,68,0.15)';
    csvStatus.style.borderColor  = 'rgba(239,68,68,0.3)';
    csvStatus.style.color        = '#fca5a5';
    csvStatus.classList.remove('hidden');
    setTimeout(() => csvStatus.classList.add('hidden'), 4000);
  } else {
    csvStatus.innerHTML =
      escapeHtml(message) +
      ' <button id="resetCsvBtn" class="reset-csv-btn" title="Clear and reset">×</button>';
    csvStatus.style.background  = '';
    csvStatus.style.borderColor = '';
    csvStatus.style.color       = '';
    csvStatus.classList.remove('hidden');

    document.getElementById('resetCsvBtn').addEventListener('click', (e) => {
      e.stopPropagation();
      resetToEmpty();
    });
  }
}
