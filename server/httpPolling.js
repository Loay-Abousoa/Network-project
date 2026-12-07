// Protocol B: phones send with normal HTTP requests and keep asking the server for new messages

const express = require('express');
const messages = require('./messages');
const connections = require('./connections');
const stats = require('./stats');

// How long the server holds an "anything new?" request before answering with nothing
const waitMs = 25000;

// Phones using Protocol B and the last time we heard from them
const lastSeen = new Map();

// Requests waiting for a new message, for each name
const waiting = new Map();

// Everyone online on either protocol
function allOnline() {
  const now = Date.now();
  const names = connections.names();
  for (const [name, time] of lastSeen) {
    if (now - time < waitMs + 5000 && !names.includes(name)) names.push(name);
  }
  return names;
}

// Answer one waiting request with this person's new messages
function answer(name, entry) {
  clearTimeout(entry.timer);
  entry.res.json({ messages: messages.since(name, entry.since), users: allOnline() });
}

// Take a request off the waiting list
function stopWaiting(name, entry) {
  const list = waiting.get(name);
  if (!list) return;
  const index = list.indexOf(entry);
  if (index !== -1) list.splice(index, 1);
  if (list.length === 0) waiting.delete(name);
}

// A new message was saved, so answer anyone waiting for it straight away
messages.onNew((msg) => {
  const list = waiting.get(msg.to);
  if (!list) return;
  waiting.delete(msg.to);
  for (const entry of list) answer(msg.to, entry);
});

function setup(app) {
  app.use(express.json());

  // Send a message
  app.post('/api/send', (req, res) => {
    const { name, id, to, text } = req.body;
    if (!name || !id) return res.status(400).json({ error: 'name and id are needed' });
    lastSeen.set(name, Date.now());

    const saved = messages.save(id, name, to, text);
    if (saved) {
      stats.countMessage(JSON.stringify(req.body).length);
      // Also deliver it right away if the receiver is on Protocol A
      connections.sendTo(to, { type: 'MSG', ...saved });
      console.log(name + ' -> ' + to + ' (Protocol B)');
    } else {
      console.log('Duplicate ignored: ' + id);
    }

    // Confirm it (even if it was a repeat) so the phone stops resending
    res.json({ type: 'ACK', id: id });
  });

  // Ask for new messages, and wait if there are none yet
  app.get('/api/poll', (req, res) => {
    const name = req.query.name;
    const since = Number(req.query.since) || 0;
    if (!name) return res.status(400).json({ error: 'name is needed' });

    // A phone that just joined gets an answer straight away, so it sees who is online
    const justJoined = !allOnline().includes(name);
    lastSeen.set(name, Date.now());

    const entry = { res: res, since: since, timer: null };

    // Something new is already there (or the phone just joined), so answer straight away
    if (justJoined || messages.since(name, since).length > 0) {
      return answer(name, entry);
    }

    // Nothing new yet, so wait until a message comes or 25 seconds pass
    entry.timer = setTimeout(() => {
      stopWaiting(name, entry);
      answer(name, entry);
    }, waitMs);
    if (!waiting.has(name)) waiting.set(name, []);
    waiting.get(name).push(entry);

    // The phone stopped waiting (closed the page or lost Wi-Fi)
    res.on('close', () => {
      clearTimeout(entry.timer);
      stopWaiting(name, entry);
    });
  });
}

module.exports = { setup, allOnline };