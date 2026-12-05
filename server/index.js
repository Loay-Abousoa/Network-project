const express = require('express');
const http = require('http');
const path = require('path');
const { WebSocketServer } = require('ws');
const connections = require('./connections');

const PORT = 3000;
const app = express();

// Send the phones the page inside the "public" folder
app.use(express.static(path.join(__dirname, 'public')));

// One server for both the web page and the live connections
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

// Runs every time a phone opens a live connection
wss.on('connection', (socket) => {
  let name = null;

  socket.on('message', (data) => {
    let msg;
    try {
      msg = JSON.parse(data);
    } catch {
      return; // ignore broken messages instead of crashing
    }

    // First message from a phone says who it is
    if (msg.type === 'JOIN') {
      name = msg.name;
      connections.add(name, socket);
      console.log(name + ' connected. Online: ' + connections.count());
      sendOnlineList();
    }
  });

  // Runs when a phone disconnects
  socket.on('close', () => {
    if (name) {
      connections.remove(name);
      console.log(name + ' left. Online: ' + connections.count());
      sendOnlineList();
    }
  });
});

// Tell every connected phone who is online
function sendOnlineList() {
  const msg = JSON.stringify({ type: 'ONLINE', users: connections.names() });
  for (const socket of connections.all()) {
    socket.send(msg);
  }
}

server.listen(PORT, '0.0.0.0', () => {
  console.log('Server running on port ' + PORT);
});