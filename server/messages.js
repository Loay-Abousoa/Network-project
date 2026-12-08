// Stores every chat message so nothing gets lost if someone is offline

const groups = require('./groups');

const allMessages = [];
const seenIds = new Set();
let lastNumber = 0;

// Functions to call whenever a new message is saved
const listeners = [];

// Give the message the next number and keep it, or return null if we already have its id
function store(id, fields) {
  if (seenIds.has(id)) return null;
  seenIds.add(id);
  lastNumber++;
  const msg = { seq: lastNumber, id: id, ...fields, time: Date.now() };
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
