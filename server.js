const express = require('express');
const path = require('path');
const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');

puppeteer.use(StealthPlugin());

const app = express();
const PORT = 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ---------------------------------------------------------------------------
// Scrape a Pinterest board URL → return array of pin objects
// ---------------------------------------------------------------------------
app.post('/api/scrape', async (req, res) => {
  const { url } = req.body;
  if (!url || !url.includes('pinterest.')) {
    return res.status(400).json({ error: 'Please provide a valid Pinterest board URL.' });
  }

  // Normalise URL — strip trailing slashes, ensure it's pointing at a board
  const boardUrl = url.trim().replace(/\/?$/, '/');

  let browser;
  try {
    browser = await puppeteer.launch({
      headless: 'new',
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-web-security',
        '--lang=en-US,en',
      ],
    });

    const page = await browser.newPage();

    // Set a realistic viewport + user agent
    await page.setViewport({ width: 1280, height: 900 });
    await page.setExtraHTTPHeaders({ 'Accept-Language': 'en-US,en;q=0.9' });

    // We'll intercept Pinterest's API responses instead of DOM-crawling images.
    // Pinterest fires GET requests to /resource/BoardFeedResource/ for each page
    // of pins — these return clean JSON with full image data.
    const pins = [];
    const seenIds = new Set();

    page.on('response', async (response) => {
      const respUrl = response.url();
      if (
        respUrl.includes('BoardFeedResource') ||
        respUrl.includes('/resource/BoardResource') ||
        respUrl.includes('search/pins')
      ) {
        try {
          const json = await response.json();
          const items =
            json?.resource_response?.data ||
            json?.resource_response?.data?.results ||
            [];
          for (const item of items) {
            if (!item || !item.id || seenIds.has(item.id)) continue;
            seenIds.add(item.id);

            const images = item.images || {};
            // Pick best image
            const imgUrl =
              images['736x']?.url ||
              images['600x']?.url ||
              images['474x']?.url ||
              images['236x']?.url ||
              null;

            if (!imgUrl) continue;

            pins.push({
              id: item.id,
              title: item.title || item.grid_title || '',
              description: item.description || '',
              link: item.link
                ? item.link
                : `https://www.pinterest.com/pin/${item.id}/`,
              image: imgUrl,
              width: images['736x']?.width || images['600x']?.width || null,
              height: images['736x']?.height || images['600x']?.height || null,
            });
          }
        } catch {
          // non-JSON response — skip
        }
      }
    });

    // Navigate to the board
    await page.goto(boardUrl, { waitUntil: 'networkidle2', timeout: 30000 });

    // Scroll loop — keep scrolling until no new pins appear for 3 iterations
    let lastCount = 0;
    let staleRounds = 0;
    const MAX_STALE = 4;
    const SCROLL_DELAY = 1800;

    while (staleRounds < MAX_STALE) {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await new Promise(r => setTimeout(r, SCROLL_DELAY));

      if (pins.length === lastCount) {
        staleRounds++;
      } else {
        staleRounds = 0;
        lastCount = pins.length;
      }
    }

    await browser.close();

    if (pins.length === 0) {
      return res.status(404).json({ error: 'No pins found. The board may be private or the URL may be incorrect.' });
    }

    return res.json({ pins, total: pins.length });
  } catch (err) {
    if (browser) await browser.close().catch(() => { });
    console.error('Scrape error:', err.message);
    return res.status(500).json({ error: `Scraping failed: ${err.message}` });
  }
});

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------
app.listen(PORT, () => {
  console.log(`\n  🔀  Shufflr is running at http://localhost:${PORT}\n`);
});
