const express = require('express');
const bcrypt = require('bcrypt');
const crypto = require('crypto');
const db = require('./db');

const router = express.Router();

// Functions to call whenever someone makes a new account
const registerListeners = [];

router.post('/register', async (req, res) => {
  const { username, password } = req.body || {};

  if (typeof username !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ error: 'Enter a username and a password.' });
  }

  const name = username.trim();

  // Group ids start with "group-", so a person can't use a name like that
  if (name.length < 3 || name.length > 30 || name.toLowerCase().startsWith('group-')) {
    return res.status(400).json({ error: 'The username needs 3 to 30 characters.' });
  }

  if (password.length < 4) {
    return res.status(400).json({ error: 'The password needs at least 4 characters.' });
  }

  const hash = await bcrypt.hash(password, 10);

  try {
    db.prepare(
      'INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?)'
    ).run(name, hash, Date.now());
  } catch (e) {
    return res.status(409).json({ error: 'That username is already taken.' });
  }

  for (const listener of registerListeners) listener(name);

  res.json({ ok: true });
});

router.post('/login', async (req, res) => {
  const { username, password } = req.body || {};

  if (typeof username !== 'string' || typeof password !== 'string') {
    return res.status(401).json({ error: 'Wrong username or password.' });
  }

  const row = db.prepare('SELECT * FROM users WHERE username = ?').get(username.trim());

  const ok = row && (await bcrypt.compare(password, row.password_hash));
  if (!ok) {
    return res.status(401).json({ error: 'Wrong username or password.' });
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

// The username a login token belongs to, or null if the token is not valid
function usernameFromToken(token) {
  if (typeof token !== 'string' || token === '') return null;
  const row = db.prepare(
    'SELECT users.username FROM sessions JOIN users ON users.id = sessions.user_id WHERE sessions.token = ?'
  ).get(token);
  return row ? row.username : null;
}

// Does this name have an account?
function isRegistered(name) {
  return !!db.prepare('SELECT 1 FROM users WHERE username = ?').get(name);
}

// Every username that has an account
function allUsernames() {
  return db.prepare('SELECT username FROM users ORDER BY username').all().map(row => row.username);
}

// Work out who is sending something.
// A logged-in phone sends its token, so we use the account's name.
// The test pages send a plain name, which is only allowed if nobody has an account with that name,
// so nobody can pretend to be a real user without their password.
function whoIs(token, name) {
  const user = usernameFromToken(token);
  if (user) return user;
  if (typeof name === 'string' && name !== '' && !isRegistered(name)) return name;
  return null;
}

// Let other files know whenever someone makes a new account
function onRegister(listener) {
  registerListeners.push(listener);
}

module.exports = { router, requireAuth, usernameFromToken, isRegistered, allUsernames, whoIs, onRegister };
