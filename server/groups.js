// Keeps the chat groups: who is in each group, and the rules for making one

// The four people who can use the chat (must match the list in public/app.js)
const knownUsers = ['Loay Abouosa', 'Mohamed Ayman', 'Mohab Bassem', 'Nour EL Sayes'];

// A group needs at least this many people, counting the person who makes it
const minMembers = 3;

const maxNameLength = 40;

const allGroups = new Map(); // group id -> group
let lastGroupNumber = 0;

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
    if (!knownUsers.includes(person)) throw new Error('Unknown user: ' + person);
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

module.exports = { create, get, isMember, forUser, onCreate };
