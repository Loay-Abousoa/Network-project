// Keeps the chat groups: who is in each group, and the rules for making one

const db = require('./db');

// Groups are also saved in the database, so a restart loses nothing
db.exec(`
CREATE TABLE IF NOT EXISTS chat_groups (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  members    TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
`);

const insertGroup = db.prepare(
  'INSERT INTO chat_groups (id, name, members, created_by, created_at) VALUES (?, ?, ?, ?, ?)'
);

// Who can be put in a group. index.js sets this to "has an account, or is online right now".
let isKnownUser = () => false;

function setUserCheck(check) {
  isKnownUser = check;
}

// A group needs at least this many people, counting the person who makes it
const minMembers = 3;

const maxNameLength = 40;

const allGroups = new Map(); // group id -> group
let lastGroupNumber = 0;

// When the server starts, load the groups saved before
for (const row of db.prepare('SELECT * FROM chat_groups ORDER BY created_at').all()) {
  allGroups.set(row.id, {
    id: row.id,
    name: row.name,
    members: JSON.parse(row.members),
    createdBy: row.created_by,
    createdAt: row.created_at
  });
  lastGroupNumber = Math.max(lastGroupNumber, Number(row.id.slice('group-'.length)) || 0);
}

// Functions to call whenever a new group is made
const listeners = [];

// Make a group. The creator is always a member.
// Throws an Error saying what is wrong if the group is not allowed.
function create(creator, name, members) {
  if (typeof name !== 'string' || name.trim() === '') {
    throw new Error('A group needs a name');
  }
  name = name.trim();
  if (name.length > maxNameLength) {
    throw new Error('The group name is too long (max ' + maxNameLength + ' characters)');
  }
  if (!Array.isArray(members)) {
    throw new Error('members must be a list of names');
  }

  // A Set removes repeated names, so the same person can't be counted twice
  const people = [...new Set([creator, ...members])];
  for (const person of people) {
    if (!isKnownUser(person)) throw new Error('Unknown user: ' + person);
  }
  if (people.length < minMembers) {
    throw new Error('A group needs at least ' + minMembers + ' different members');
  }

  lastGroupNumber++;
  // The "group-" start means a group id can never be the same as a person's name
  const group = {
    id: 'group-' + lastGroupNumber,
    name: name,
    members: people,
    createdBy: creator,
    createdAt: Date.now()
  };
  insertGroup.run(group.id, group.name, JSON.stringify(group.members), group.createdBy, group.createdAt);
  allGroups.set(group.id, group);
  for (const listener of listeners) listener(group);
  return group;
}

// Get a group by its id (undefined if there is no such group)
function get(id) {
  return allGroups.get(id);
}

// Is this person in this group?
function isMember(id, name) {
  const group = allGroups.get(id);
  return !!group && group.members.includes(name);
}

// Every group this person is in
function forUser(name) {
  return [...allGroups.values()].filter(group => group.members.includes(name));
}

// Let other files know whenever a new group is made
function onCreate(listener) {
  listeners.push(listener);
}

module.exports = { create, get, isMember, forUser, onCreate, setUserCheck };
