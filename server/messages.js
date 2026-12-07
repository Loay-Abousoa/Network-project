// Stores every chat message so nothing gets lost if someone is offline

const allMessages = [];
const seenIds = new Set();
let lastNumber = 0;

// Save a new message, or return null if we already have it
function save(id, from, to, text) {
  if (seenIds.has(id)) return null;
  seenIds.add(id);
  lastNumber++;
  const msg = { seq: lastNumber, id: id, from: from, to: to, text: text, time: Date.now() };
  allMessages.push(msg);
  return msg;
}

// Get all messages for this person after the number they already have
function since(name, seq) {
  return allMessages.filter(m => m.seq > seq && (m.to === name || m.from === name));
}

module.exports = { save, since };