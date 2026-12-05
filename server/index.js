const express = require('express');
const http = require('http');
const path = require('path');
const { WebSocketServer } = require('ws');
const connections = require('./connections');
const { startCheck } = require('./checkIfConnected');
const stats = require('./stats');

const PORT = 3000;
const app = express();

// Send the phones the page inside the "public" folder
app.use(express.static(path.join(__dirname, 'public')));

// The stats page asks this address for the latest numbers every second
app.get('/api/stats', (req, res) => {
  res.json(stats.getStats(connections.count()));
});

// One server for both the web page and the live connections
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

// Every 5 seconds, remove phones that stopped answering
startCheck(wss);

// Runs every time a phone opens a live connection
wss.on('connection', (socket) => {
  let name = null;

  socket.on('message', (data) => {
    let msg;
    try {
      msg = JSON.parse(data);
    } catch {
      return; // ignore broken messages 
    }

    // First message from a phone says who it is
    if (msg.type === 'JOIN') {
      name = msg.name;
      connections.add(name, socket);
      console.log(name + ' connected. Online: ' + connections.count());
      sendOnlineList();
    }

    // A chat message: deliver it ONLY to the person it is for
    if (msg.type === 'MSG' && name) {
      stats.countMessage(data.length); // count for the stats page
      const delivered = connections.sendTo(msg.to, {
        type: 'MSG',
        from: name,
        text: msg.text
      });
      console.log(name + ' -> ' + msg.to + (delivered ? ' (delivered)' : ' (not online)'));
    }
  });

  // Runs when a phone disconnects (closed tab, or cut off by the check)
  socket.on('close', () => {
    if (name) {
      connections.remove(name, socket);
      console.log(name + ' left. Online: ' + connections.count());
      sendOnlineList();
    }
  });

  // If one phone's connection has an error, ignore it so the server keeps running
  socket.on('error', () => {});
});

// Tell every connected phone who is online
function sendOnlineList() {
  connections.sendToAll({ type: 'ONLINE', users: connections.names() });
}

server.listen(PORT, '0.0.0.0', () => {
  console.log('Server running on port ' + PORT);
});