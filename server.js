require('dotenv').config();
const express = require('express');
const session = require('express-session');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

const PINTEREST_API = 'https://api.pinterest.com/v5';
const PINTEREST_OAUTH = 'https://www.pinterest.com/oauth';

// ---------------------------------------------------------------------------
// Session
// ---------------------------------------------------------------------------
app.use(session({
  secret: process.env.SESSION_SECRET || 'shufflr-dev-secret',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 24 * 60 * 60 * 1000 } // 24 h
}));

// ---------------------------------------------------------------------------
// Static files
// ---------------------------------------------------------------------------
app.use(express.static(path.join(__dirname, 'public')));

// ---------------------------------------------------------------------------
// Auth status
// ---------------------------------------------------------------------------
app.get('/api/auth/status', (req, res) => {
  res.json({ authenticated: !!req.session.accessToken });
});

// ---------------------------------------------------------------------------
// Step 1 — redirect user to Pinterest OAuth
// ---------------------------------------------------------------------------
app.get('/auth', (req, res) => {
  const params = new URLSearchParams({
    client_id: process.env.PINTEREST_APP_ID,
    redirect_uri: process.env.REDIRECT_URI,
    response_type: 'code',
    scope: 'boards:read,pins:read',
  });
  res.redirect(`${PINTEREST_OAUTH}/?${params}`);
});

// ---------------------------------------------------------------------------
// Step 2 — OAuth callback → exchange code for token
// ---------------------------------------------------------------------------
app.get('/callback', async (req, res) => {
  const { code } = req.query;
  if (!code) return res.status(400).send('Missing authorization code');

  try {
    const credentials = Buffer.from(
      `${process.env.PINTEREST_APP_ID}:${process.env.PINTEREST_APP_SECRET}`
    ).toString('base64');

    const tokenRes = await fetch(`${PINTEREST_API}/oauth/token`, {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${credentials}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: process.env.REDIRECT_URI,
      }),
    });

    if (!tokenRes.ok) {
      const err = await tokenRes.text();
      console.error('Token exchange failed:', err);
      return res.status(500).send('OAuth token exchange failed');
    }

    const data = await tokenRes.json();
    req.session.accessToken = data.access_token;
    req.session.refreshToken = data.refresh_token;

    res.redirect('/');
  } catch (err) {
    console.error('OAuth callback error:', err);
    res.status(500).send('Something went wrong during authentication');
  }
});

// ---------------------------------------------------------------------------
// Logout
// ---------------------------------------------------------------------------
app.get('/auth/logout', (req, res) => {
  req.session.destroy(() => res.redirect('/'));
});

// ---------------------------------------------------------------------------
// Middleware — require auth for /api routes below
// ---------------------------------------------------------------------------
function requireAuth(req, res, next) {
  if (!req.session.accessToken) {
    return res.status(401).json({ error: 'Not authenticated' });
  }
  next();
}

// ---------------------------------------------------------------------------
// List the user's boards
// ---------------------------------------------------------------------------
app.get('/api/boards', requireAuth, async (req, res) => {
  try {
    let boards = [];
    let bookmark = null;

    do {
      const params = new URLSearchParams({ page_size: '100' });
      if (bookmark) params.set('bookmark', bookmark);

      const resp = await fetch(`${PINTEREST_API}/boards?${params}`, {
        headers: { Authorization: `Bearer ${req.session.accessToken}` },
      });

      if (!resp.ok) {
        const err = await resp.text();
        console.error('Boards fetch failed:', err);
        return res.status(resp.status).json({ error: 'Failed to fetch boards' });
      }

      const data = await resp.json();
      boards = boards.concat(data.items || []);
      bookmark = data.bookmark || null;
    } while (bookmark);

    res.json(boards.map(b => ({
      id: b.id,
      name: b.name,
      description: b.description,
      pinCount: b.pin_count,
      imageUrl: b.media?.image_cover_url || null,
    })));
  } catch (err) {
    console.error('Error fetching boards:', err);
    res.status(500).json({ error: 'Internal error' });
  }
});

// ---------------------------------------------------------------------------
// Fetch ALL pins from a board (handles pagination)
// ---------------------------------------------------------------------------
app.get('/api/boards/:boardId/pins', requireAuth, async (req, res) => {
  try {
    const { boardId } = req.params;
    let pins = [];
    let bookmark = null;

    do {
      const params = new URLSearchParams({ page_size: '250' });
      if (bookmark) params.set('bookmark', bookmark);

      const resp = await fetch(
        `${PINTEREST_API}/boards/${boardId}/pins?${params}`,
        { headers: { Authorization: `Bearer ${req.session.accessToken}` } }
      );

      if (!resp.ok) {
        const err = await resp.text();
        console.error('Pins fetch failed:', err);
        return res.status(resp.status).json({ error: 'Failed to fetch pins' });
      }

      const data = await resp.json();
      pins = pins.concat(data.items || []);
      bookmark = data.bookmark || null;
    } while (bookmark);

    res.json(pins.map(p => ({
      id: p.id,
      title: p.title || '',
      description: p.description || '',
      link: p.link || `https://www.pinterest.com/pin/${p.id}/`,
      images: p.media?.images || {},
    })));
  } catch (err) {
    console.error('Error fetching pins:', err);
    res.status(500).json({ error: 'Internal error' });
  }
});

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------
app.listen(PORT, () => {
  console.log(`\n  🔀  Shufflr is running at http://localhost:${PORT}\n`);
});
