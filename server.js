const express = require('express');
const path = require('path');
const https = require('https');
const http = require('http');
const { URL } = require('url');
const archiver = require('archiver');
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
              // pinterestUrl always points to the pin page on Pinterest
              pinterestUrl: `https://www.pinterest.com/pin/${item.id}/`,
              // link is the original external destination (may be empty)
              link: item.link || '',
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
// Download all board images as a ZIP
// POST /api/download  { pins: [{id, image, title}] }
// ---------------------------------------------------------------------------

/**
 * Fetch a remote URL and return a Buffer.
 * Follows up to 5 redirects, handles both http and https.
 */
function fetchBuffer(rawUrl, redirectsLeft = 5) {
  return new Promise((resolve, reject) => {
    if (redirectsLeft === 0) return reject(new Error('Too many redirects'));
    let parsedUrl;
    try {
      parsedUrl = new URL(rawUrl);
    } catch {
      return reject(new Error(`Invalid URL: ${rawUrl}`));
    }

    const lib = parsedUrl.protocol === 'https:' ? https : http;
    const req = lib.get(rawUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; Shufflr/2.0)',
        'Referer': 'https://www.pinterest.com/',
      },
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return resolve(fetchBuffer(res.headers.location, redirectsLeft - 1));
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`HTTP ${res.statusCode} for ${rawUrl}`));
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks)));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.setTimeout(15000, () => { req.destroy(new Error('Request timed out')); });
  });
}

app.post('/api/download', async (req, res) => {
  const { pins } = req.body;
  if (!Array.isArray(pins) || pins.length === 0) {
    return res.status(400).json({ error: 'No pins provided.' });
  }

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', 'attachment; filename="pinterest-board.zip"');

  const archive = archiver('zip', { zlib: { level: 1 } });
  archive.on('error', (err) => {
    console.error('Archive error:', err.message);
    // Can't set status at this point if headers already sent
    res.end();
  });
  archive.pipe(res);

  // Fetch images concurrently in small batches to avoid hammering the CDN
  const BATCH = 8;
  for (let i = 0; i < pins.length; i += BATCH) {
    const batch = pins.slice(i, i + BATCH);
    await Promise.all(
      batch.map(async (pin) => {
        try {
          const buf = await fetchBuffer(pin.image);
          // Derive a safe filename
          const ext = (pin.image.split('?')[0].split('.').pop() || 'jpg').replace(/[^a-z0-9]/gi, '').slice(0, 5) || 'jpg';
          const safeName = (pin.title || pin.id || String(i))
            .replace(/[^\w\s-]/g, '')
            .trim()
            .replace(/\s+/g, '_')
            .slice(0, 60) || pin.id;
          archive.append(buf, { name: `${safeName}_${pin.id}.${ext}` });
        } catch (err) {
          console.warn(`Skipping pin ${pin.id}: ${err.message}`);
        }
      })
    );
  }

  await archive.finalize();
});

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------
app.listen(PORT, () => {
  console.log(`\n  🔀  Shufflr is running at http://localhost:${PORT}\n`);
});
