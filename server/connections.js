// Keeps track of which phones are connected right now
const clients = new Map(); // name -> connection

function add(name, socket) { clients.set(name, socket); }
function remove(name) { clients.delete(name); }
function count() { return clients.size; }
function names() { return [...clients.keys()]; }
function all() { return [...clients.values()]; }

module.exports = { add, remove, count, names, all };