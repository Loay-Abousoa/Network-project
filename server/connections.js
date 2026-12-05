// Keeps track of which phones are connected right now
const clients = new Map(); // name -> connection

function add(name, socket) { clients.set(name, socket); }
function remove(name, socket) {
  if (clients.get(name) === socket) clients.delete(name);
}
function count() { return clients.size; }
function names() { return [...clients.keys()]; }

// Send data to one person. Returns false if they are not connected.
function sendTo(name, data) {
  const socket = clients.get(name);
  if (socket && socket.readyState === 1) { 
    socket.send(JSON.stringify(data));
    return true;
  }
  return false;
}

// Send data to everyone who is connected
function sendToAll(data) {
  for (const name of clients.keys()) {
    sendTo(name, data);
  }
}

module.exports = { add, remove, count, names, sendTo, sendToAll };