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
    const scaleControl = $('#scale-control');
    const scaleSlider = $('#scale-slider');
    const downloadBtn = $('#download-btn');
    const downloadBtnText = $('#download-btn-text');

    let currentPins = [];

    // ── Expose resetToHero globally (used by error button's onclick) ─────────
    window.resetToHero = resetToHero;

    // ── Scale slider ──────────────────────────────────────────────────────────
    // Maps slider value (1–8) → column count. Higher value = more columns = smaller pins.
    // Reversed so sliding right = bigger items (fewer columns).
    const SLIDER_MAX = 8;
    function sliderToColumns(val) {
        // val 8 → 2 columns (big), val 1 → 9 columns (small)
        return SLIDER_MAX - parseInt(val, 10) + 2;
    }

    function applyScale(val) {
        const cols = sliderToColumns(val);
        masonry.style.setProperty('--col-count', cols);
    }

    scaleSlider.addEventListener('input', () => {
        applyScale(scaleSlider.value);
    });

    // Initialise CSS variable from default slider value
    applyScale(scaleSlider.value);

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

    // ── Download board ────────────────────────────────────────────────────────
    downloadBtn.addEventListener('click', async () => {
        if (currentPins.length === 0) return;

        setDownloadLoading(true);

        try {
            const res = await fetch('/api/download', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    pins: currentPins.map(p => ({ id: p.id, image: p.image, title: p.title })),
                }),
            });

            if (!res.ok) {
                const data = await res.json().catch(() => ({}));
                throw new Error(data.error || `Server error (${res.status})`);
            }

            // Stream the ZIP blob and trigger a download
            const blob = await res.blob();
            const objectUrl = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = objectUrl;
            a.download = 'pinterest-board.zip';
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(objectUrl);
        } catch (err) {
            alert(`Download failed: ${err.message}`);
        } finally {
            setDownloadLoading(false);
        }
    });

    function setDownloadLoading(loading) {
        downloadBtn.disabled = loading;
        if (loading) {
            downloadBtn.classList.add('is-loading');
            downloadBtnText.textContent = 'Downloading…';
        } else {
            downloadBtn.classList.remove('is-loading');
            downloadBtnText.textContent = 'Download Board';
        }
    }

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
            // Always link to the Pinterest pin page
            card.href = pin.pinterestUrl || `https://www.pinterest.com/pin/${pin.id}/`;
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
        scaleControl.style.display = 'none';
        downloadBtn.style.display = 'none';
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
        scaleControl.style.display = '';
        downloadBtn.style.display = '';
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
        scaleControl.style.display = 'none';
        downloadBtn.style.display = 'none';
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
