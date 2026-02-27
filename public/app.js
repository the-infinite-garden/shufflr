/* ═══════════════════════════════════════════════════════════════════════════
   Shufflr v2 — Frontend (web-scraper edition, no auth required)
   ═══════════════════════════════════════════════════════════════════════════ */

(() => {
    const $ = (s) => document.querySelector(s);

    // DOM refs
    const scrapeForm = $('#scrape-form');
    const boardUrlInput = $('#board-url-input');
    const loadBtn = $('#load-btn');
    const hero = $('#hero');
    const heroEl = $('#hero');
    const loadingEl = $('#loading');
    const loadingHeadline = $('#loading-headline');
    const liveCountEl = $('#live-count');
    const liveNumEl = $('#live-num');
    const errorSection = $('#error-section');
    const errorMsg = $('#error-msg');
    const masonry = $('#masonry');
    const shuffleBtn = $('#shuffle-btn');
    const pinBadge = $('#pin-badge');

    let currentPins = [];

    // ── Expose resetToHero globally (used by error button's onclick) ─────────
    window.resetToHero = resetToHero;

    // ── Events ───────────────────────────────────────────────────────────────
    scrapeForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const url = boardUrlInput.value.trim();
        if (url) loadBoard(url);
    });

    shuffleBtn.addEventListener('click', () => {
        shuffleArray(currentPins);
        renderPins(currentPins);
        shuffleBtn.querySelector('.shuffle-icon').style.transform = 'rotate(180deg)';
        setTimeout(() => {
            shuffleBtn.querySelector('.shuffle-icon').style.transform = '';
        }, 400);
    });

    // ── Load a board ─────────────────────────────────────────────────────────
    async function loadBoard(url) {
        showLoading();

        try {
            const res = await fetch('/api/scrape', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ url }),
            });

            const data = await res.json();

            if (!res.ok || data.error) {
                showError(data.error || `Server error (${res.status})`);
                return;
            }

            currentPins = data.pins;
            showPins(currentPins);
        } catch (err) {
            showError(`Network error: ${err.message}`);
        }
    }

    // ── Render masonry grid ───────────────────────────────────────────────────
    function renderPins(pins) {
        masonry.innerHTML = '';
        const frag = document.createDocumentFragment();

        pins.forEach((pin, i) => {
            const card = document.createElement('a');
            card.className = 'pin-card';
            card.href = pin.link;
            card.target = '_blank';
            card.rel = 'noopener noreferrer';
            // Stagger up to 600ms
            card.style.animationDelay = `${Math.min(i * 25, 600)}ms`;

            const img = document.createElement('img');
            img.loading = 'lazy';
            img.src = pin.image;
            img.alt = pin.title || 'Pinterest pin';
            // Set aspect ratio if we have dimensions to avoid layout shift
            if (pin.width && pin.height) {
                img.style.aspectRatio = `${pin.width} / ${pin.height}`;
            }

            card.appendChild(img);

            if (pin.title) {
                const info = document.createElement('div');
                info.className = 'pin-info';
                const title = document.createElement('div');
                title.className = 'pin-title';
                title.textContent = pin.title;
                info.appendChild(title);
                card.appendChild(info);
            }

            frag.appendChild(card);
        });

        masonry.appendChild(frag);
    }

    // ── Fisher-Yates shuffle ──────────────────────────────────────────────────
    function shuffleArray(arr) {
        for (let i = arr.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [arr[i], arr[j]] = [arr[j], arr[i]];
        }
        return arr;
    }

    // ── UI state helpers ──────────────────────────────────────────────────────
    function showLoading() {
        heroEl.style.display = 'none';
        masonry.style.display = 'none';
        errorSection.style.display = 'none';
        loadingEl.style.display = '';
        loadingHeadline.textContent = 'Opening Pinterest board…';
        liveCountEl.style.display = 'none';
        shuffleBtn.style.display = 'none';
        pinBadge.style.display = 'none';
        loadBtn.classList.add('is-loading');
        loadBtn.disabled = true;

        // Animate the loading headline messages
        const messages = [
            'Opening Pinterest board…',
            'Scrolling through pins…',
            'Collecting images…',
            'Almost there…',
        ];
        let mi = 0;
        loadingEl._msgTimer = setInterval(() => {
            mi = (mi + 1) % messages.length;
            loadingHeadline.textContent = messages[mi];
        }, 4000);
    }

    function showPins(pins) {
        clearInterval(loadingEl._msgTimer);
        loadingEl.style.display = 'none';
        loadBtn.classList.remove('is-loading');
        loadBtn.disabled = false;
        masonry.style.display = '';
        shuffleBtn.style.display = '';
        pinBadge.textContent = `${pins.length} pins`;
        pinBadge.style.display = '';

        renderPins(pins);
        masonry.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    function showError(msg) {
        clearInterval(loadingEl._msgTimer);
        loadingEl.style.display = 'none';
        loadBtn.classList.remove('is-loading');
        loadBtn.disabled = false;
        masonry.style.display = 'none';
        shuffleBtn.style.display = 'none';
        pinBadge.style.display = 'none';
        errorSection.style.display = '';
        errorMsg.textContent = msg;
    }

    function resetToHero() {
        errorSection.style.display = 'none';
        masonry.style.display = 'none';
        heroEl.style.display = '';
        boardUrlInput.value = '';
        boardUrlInput.focus();
    }
})();
