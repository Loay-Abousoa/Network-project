// Protocol B: phones send with normal HTTP requests and keep asking the server for new messages

const express = require('express');
const messages = require('./messages');
const groups = require('./groups');
const connections = require('./connections');
const stats = require('./stats');
const auth = require('./auth');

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

// Answer one waiting request with this person's new messages and the groups they are in
function answer(name, entry) {
  clearTimeout(entry.timer);
  entry.res.json({
    messages: messages.since(name, entry.since),
    users: allOnline(),
    everyone: auth.allUsernames(),
    groups: groups.forUser(name)
  });
}

// Take a request off the waiting list
function stopWaiting(name, entry) {
  const list = waiting.get(name);
  if (!list) return;
  const index = list.indexOf(entry);
  if (index !== -1) list.splice(index, 1);
  if (list.length === 0) waiting.delete(name);
}

// Answer every request this person has waiting, straight away
function wake(name) {
  const list = waiting.get(name);
  if (!list) return;
  waiting.delete(name);
  for (const entry of list) answer(name, entry);
}

// A new message was saved, so answer anyone waiting for it straight away.
// A one-to-one message is for one person. A group message is for every member except the sender
// (the sender already shows it and gets an ACK, the same as for one-to-one messages).
messages.onNew((msg) => {
  if (msg.group) {
    for (const member of groups.get(msg.to).members) {
      if (member !== msg.from) wake(member);
    }
  } else {
    wake(msg.to);
  }
});

// A new group was made, so every member who is waiting hears about it straight away
groups.onCreate((group) => {
  for (const member of group.members) wake(member);
});

function setup(app) {
  app.use(express.json());

  // Send a message
  app.post('/api/send', (req, res) => {
    const { id, to, text } = req.body;

    // Who is sending: the account of the login token (or a test page's plain name)
    const name = auth.whoIs(req.headers.authorization, req.body.name);
    if (!name) return res.status(401).json({ error: 'Please log in again.' });
    if (!id) return res.status(400).json({ error: 'id is needed' });
    lastSeen.set(name, Date.now());

    // A message to a group's id is a group message, anything else is one-to-one
    const toGroup = !!groups.get(to);
    let saved;
    try {
      saved = toGroup ? messages.saveGroup(id, name, to, text) : messages.save(id, name, to, text);
    } catch (error) {
      // The sender is not in that group: don't save it and don't confirm it
      return res.status(403).json({ error: error.message });
    }

    if (saved) {
      stats.countMessage(JSON.stringify(req.body).length);
      // Also deliver it right away if the receiver is on Protocol A
      // (group messages are sent to the members on Protocol A by groupDelivery.js)
      if (!toGroup) connections.sendTo(to, { type: 'MSG', ...saved });
      console.log(name + ' -> ' + (toGroup ? groups.get(to).name + ' (group)' : to) + ' (Protocol B)');
    } else {
      console.log('Duplicate ignored: ' + id);
    }

    // Confirm it (even if it was a repeat) so the phone stops resending
    res.json({ type: 'ACK', id: id });
  });

  // Make a group. groups.js checks the rules, and every member then hears about it
  // (Protocol A members from groupDelivery.js, Protocol B members on their next poll answer).
  app.post('/api/groups', (req, res) => {
    const { groupName, members } = req.body;
    const name = auth.whoIs(req.headers.authorization, req.body.name);
    if (!name) return res.status(401).json({ error: 'Please log in again.' });
    try {
      const group = groups.create(name, groupName, members);
      res.json({ type: 'GROUP', group: group });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  });

  // Ask for new messages, and wait if there are none yet
  app.get('/api/poll', (req, res) => {
    const name = auth.whoIs(req.headers.authorization, req.query.name);
    const since = Number(req.query.since) || 0;
    if (!name) return res.status(401).json({ error: 'Please log in again.' });

    // A phone that just joined gets an answer straight away, so it sees who is online
    const justJoined = !allOnline().includes(name);
    lastSeen.set(name, Date.now());

    const entry = { res: res, since: since, timer: null };

    // The phone can say how many groups it already knows (optional, "&groups=2").
    // If it is in more groups than that, it hasn't heard about a new group yet.
    const knownGroups = Number(req.query.groups);
    const hasNewGroup = req.query.groups !== undefined && groups.forUser(name).length > knownGroups;

    // Something new is already there (or the phone just joined), so answer straight away
    if (justJoined || hasNewGroup || messages.since(name, since).length > 0) {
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