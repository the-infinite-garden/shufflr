/* ═══════════════════════════════════════════════════════════════════════════
   Shufflr — Frontend Logic
   ═══════════════════════════════════════════════════════════════════════════ */

(() => {
    // ── DOM refs ────────────────────────────────────────────────────────────
    const $ = (s) => document.querySelector(s);
    const hero = $('#hero');
    const heroAuthBtn = $('#hero-auth-btn');
    const authBtn = $('#auth-btn');
    const logoutBtn = $('#logout-btn');
    const headerControls = $('#header-controls');
    const boardUrlInput = $('#board-url-input');
    const loadBoardBtn = $('#load-board-btn');
    const boardSelect = $('#board-select');
    const shuffleBtn = $('#shuffle-btn');
    const loadingEl = $('#loading');
    const loadingText = $('#loading-text');
    const pinCountBar = $('#pin-count-bar');
    const pinCountEl = $('#pin-count');
    const masonry = $('#masonry');
    const boardPrompt = $('#board-prompt');

    let currentPins = [];

    // ── Init ────────────────────────────────────────────────────────────────
    async function init() {
        const { authenticated } = await api('/api/auth/status');
        if (authenticated) {
            showAuthenticated();
            loadBoards();
        } else {
            showUnauthenticated();
        }
        bindEvents();
    }

    // ── UI states ───────────────────────────────────────────────────────────
    function showUnauthenticated() {
        hero.style.display = '';
        boardPrompt.style.display = 'none';
        headerControls.style.display = 'none';
        authBtn.style.display = '';
        logoutBtn.style.display = 'none';
        shuffleBtn.style.display = 'none';
        pinCountBar.style.display = 'none';
        masonry.innerHTML = '';
    }

    function showAuthenticated() {
        hero.style.display = 'none';
        boardPrompt.style.display = '';
        headerControls.style.display = '';
        authBtn.style.display = 'none';
        logoutBtn.style.display = '';
    }

    function showLoading(msg) {
        boardPrompt.style.display = 'none';
        masonry.innerHTML = '';
        pinCountBar.style.display = 'none';
        loadingEl.style.display = '';
        loadingText.textContent = msg || 'Fetching pins…';
    }

    function hideLoading() {
        loadingEl.style.display = 'none';
    }

    // ── Events ──────────────────────────────────────────────────────────────
    function bindEvents() {
        heroAuthBtn.addEventListener('click', () => location.href = '/auth');
        authBtn.addEventListener('click', () => location.href = '/auth');
        logoutBtn.addEventListener('click', () => location.href = '/auth/logout');

        shuffleBtn.addEventListener('click', () => {
            shuffleArray(currentPins);
            renderPins(currentPins);
        });

        // Board URL input
        boardUrlInput.addEventListener('input', () => {
            loadBoardBtn.disabled = !boardUrlInput.value.trim();
        });
        boardUrlInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && boardUrlInput.value.trim()) loadFromUrl();
        });
        loadBoardBtn.addEventListener('click', loadFromUrl);

        // Board dropdown
        boardSelect.addEventListener('change', () => {
            const id = boardSelect.value;
            if (id) loadPins(id);
        });
    }

    // ── Load boards into dropdown ───────────────────────────────────────────
    async function loadBoards() {
        try {
            const boards = await api('/api/boards');
            boardSelect.innerHTML = '<option value="">— Your boards —</option>';
            boards.forEach(b => {
                const opt = document.createElement('option');
                opt.value = b.id;
                opt.textContent = `${b.name}${b.pinCount ? ` (${b.pinCount})` : ''}`;
                boardSelect.appendChild(opt);
            });
        } catch (err) {
            console.error('Failed to load boards:', err);
        }
    }

    // ── Parse board URL → board ID ──────────────────────────────────────────
    function parseBoardUrl(url) {
        // Accept formats:
        //   https://www.pinterest.com/username/boardname/
        //   https://pinterest.com/username/boardname
        //   username/boardname
        //   plain board ID
        try {
            const u = new URL(url);
            const parts = u.pathname.split('/').filter(Boolean);
            // Pinterest board URLs: /<username>/<boardname>/
            if (parts.length >= 2) {
                // The API can accept username/boardname as the board_id
                return `${parts[0]}/${parts[1]}`;
            }
        } catch {
            // Not a URL — try as-is (could be "username/boardname" or raw ID)
            const trimmed = url.trim().replace(/^\/|\/$/g, '');
            if (trimmed) return trimmed;
        }
        return null;
    }

    async function loadFromUrl() {
        const boardId = parseBoardUrl(boardUrlInput.value);
        if (!boardId) return;
        await loadPins(boardId);
    }

    // ── Fetch & render pins ─────────────────────────────────────────────────
    async function loadPins(boardId) {
        showLoading('Fetching pins…');
        try {
            const pins = await api(`/api/boards/${encodeURIComponent(boardId)}/pins`);
            currentPins = pins;
            hideLoading();

            if (pins.length === 0) {
                masonry.innerHTML = '<p style="color:var(--text-muted);text-align:center;padding:40px;">No pins found in this board.</p>';
                shuffleBtn.style.display = 'none';
                pinCountBar.style.display = 'none';
                return;
            }

            pinCountEl.textContent = pins.length;
            pinCountBar.style.display = '';
            shuffleBtn.style.display = '';
            renderPins(pins);
        } catch (err) {
            hideLoading();
            masonry.innerHTML = `<p style="color:var(--accent);text-align:center;padding:40px;">Failed to load pins. ${err.message}</p>`;
            console.error(err);
        }
    }

    // ── Render masonry grid ─────────────────────────────────────────────────
    function renderPins(pins) {
        masonry.innerHTML = '';
        const fragment = document.createDocumentFragment();

        pins.forEach((pin, i) => {
            const card = document.createElement('a');
            card.className = 'pin-card';
            card.href = pin.link;
            card.target = '_blank';
            card.rel = 'noopener noreferrer';
            card.style.animationDelay = `${Math.min(i * 30, 600)}ms`;

            // Pick the best image size available
            const imgUrl = pickImage(pin.images);
            if (!imgUrl) return; // skip pins without images

            const img = document.createElement('img');
            img.loading = 'lazy';
            img.alt = pin.title || 'Pinterest pin';
            img.src = imgUrl;

            card.appendChild(img);

            // Info section (only if there's a title)
            if (pin.title) {
                const info = document.createElement('div');
                info.className = 'pin-info';
                const title = document.createElement('div');
                title.className = 'pin-title';
                title.textContent = pin.title;
                info.appendChild(title);

                if (pin.description) {
                    const desc = document.createElement('div');
                    desc.className = 'pin-desc';
                    desc.textContent = pin.description;
                    info.appendChild(desc);
                }
                card.appendChild(info);
            }

            fragment.appendChild(card);
        });

        masonry.appendChild(fragment);
    }

    // ── Pick best image URL from the images object ──────────────────────────
    function pickImage(images) {
        if (!images) return null;
        // Prefer 600x, then 400x300, then 1200x, then 150x150
        const preferOrder = ['600x', '400x300', '1200x', '150x150'];
        for (const key of preferOrder) {
            if (images[key]?.url) return images[key].url;
        }
        // Fallback: first available
        const first = Object.values(images)[0];
        return first?.url || null;
    }

    // ── Fisher-Yates shuffle ────────────────────────────────────────────────
    function shuffleArray(arr) {
        for (let i = arr.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [arr[i], arr[j]] = [arr[j], arr[i]];
        }
        return arr;
    }

    // ── API helper ──────────────────────────────────────────────────────────
    async function api(url) {
        const res = await fetch(url);
        if (!res.ok) {
            if (res.status === 401) {
                showUnauthenticated();
                throw new Error('Session expired — please reconnect.');
            }
            throw new Error(`API error: ${res.status}`);
        }
        return res.json();
    }

    // ── Go ──────────────────────────────────────────────────────────────────
    init();
})();
