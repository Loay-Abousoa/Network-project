// Stores every chat message so nothing gets lost if someone is offline or the server restarts

const db = require('./db');
const groups = require('./groups');

// Every message is also saved in the database, so a restart loses nothing
db.exec(`
CREATE TABLE IF NOT EXISTS chat_messages (
  seq      INTEGER PRIMARY KEY,
  id       TEXT UNIQUE NOT NULL,
  sender   TEXT NOT NULL,
  receiver TEXT NOT NULL,
  text     TEXT NOT NULL,
  is_group INTEGER NOT NULL,
  time     INTEGER NOT NULL
);
`);

const insertMessage = db.prepare(
  'INSERT INTO chat_messages (seq, id, sender, receiver, text, is_group, time) VALUES (?, ?, ?, ?, ?, ?, ?)'
);

const allMessages = [];
const seenIds = new Set();
let lastNumber = 0;

// Functions to call whenever a new message is saved
const listeners = [];

// When the server starts, load the messages saved before, with the same numbers
for (const row of db.prepare('SELECT * FROM chat_messages ORDER BY seq').all()) {
  const msg = { seq: row.seq, id: row.id, from: row.sender, to: row.receiver, text: row.text, time: row.time };
  if (row.is_group) msg.group = true;
  allMessages.push(msg);
  seenIds.add(row.id);
  lastNumber = row.seq;
}

// Give the message the next number and keep it, or return null if we already have its id.
// It is written to the database first, so a message is only confirmed once it is really saved.
function store(id, fields) {
  if (seenIds.has(id)) return null;
  if (typeof fields.to !== 'string' || typeof fields.text !== 'string') {
    throw new Error('A message needs a receiver and a text');
  }
  const msg = { seq: lastNumber + 1, id: id, ...fields, time: Date.now() };
  insertMessage.run(msg.seq, msg.id, msg.from, msg.to, msg.text, msg.group ? 1 : 0, msg.time);
  lastNumber = msg.seq;
  seenIds.add(id);
  allMessages.push(msg);
  for (const listener of listeners) listener(msg);
  return msg;
}

// Save a new one-to-one message, or return null if we already have it
function save(id, from, to, text) {
  return store(id, { from: from, to: to, text: text });
}

// Save a message sent to a group. "to" is the group's id and the message is marked group: true,
// so it can never be mistaken for a one-to-one message.
// Returns null if we already have it. Throws an Error if the sender is not in the group.
function saveGroup(id, from, groupId, text) {
  if (!groups.isMember(groupId, from)) {
    throw new Error(from + ' is not a member of ' + groupId);
  }
  return store(id, { from: from, to: groupId, text: text, group: true });
}

// Get all messages for this person after the number they already have:
// one-to-one messages they sent or got, and group messages from groups they are in
function since(name, seq) {
  return allMessages.filter(m => {
    if (m.seq <= seq) return false;
    if (m.group) return groups.isMember(m.to, name);
    return m.to === name || m.from === name;
  });
}

// Let other files know whenever a new message is saved
function onNew(listener) {
  listeners.push(listener);
}

module.exports = { save, saveGroup, since, onNew };
