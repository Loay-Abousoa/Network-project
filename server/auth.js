const express = require('express');
const bcrypt = require('bcrypt');
const crypto = require('crypto');
const db = require('./db');

const router = express.Router();

router.post('/register', async (req, res) => {
  const { username, password } = req.body || {};

  if (!username || !password || username.length < 3 || password.length < 4) {
    return res.status(400).json({ error: 'invalid input' });
  }

  const hash = await bcrypt.hash(password, 10);

  try {
    db.prepare(
      'INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?)'
    ).run(username, hash, Date.now());
  } catch (e) {
    return res.status(409).json({ error: 'username taken' });
  }

  res.json({ ok: true });
});

router.post('/login', async (req, res) => {
  const { username, password } = req.body || {};
  const row = db.prepare('SELECT * FROM users WHERE username = ?').get(username);

  const ok = row && (await bcrypt.compare(password, row.password_hash));
  if (!ok) {
    return res.status(401).json({ error: 'bad credentials' });
  }

  const token = crypto.randomBytes(32).toString('hex');
  db.prepare(
    'INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)'
  ).run(token, row.id, Date.now());

  res.json({ token, userId: row.id, username: row.username });
});

router.post('/logout', (req, res) => {
  const token = req.headers['authorization'];
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  res.json({ ok: true });
});

function requireAuth(req, res, next) {
  const token = req.headers['authorization'];
  if (!token) return res.status(401).json({ error: 'unauthorized' });

  const s = db.prepare('SELECT * FROM sessions WHERE token = ?').get(token);
  if (!s) return res.status(401).json({ error: 'unauthorized' });

  req.userId = s.user_id;
  next();
}

module.exports = { router, requireAuth };