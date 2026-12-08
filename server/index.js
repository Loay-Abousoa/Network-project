const express = require('express');
const http = require('http');
const path = require('path');
const { WebSocketServer } = require('ws');
const connections = require('./connections');
const { startCheck } = require('./checkIfConnected');
const stats = require('./stats');
const messages = require('./messages');
const httpPolling = require('./httpPolling');
const groups = require('./groups');
const groupDelivery = require('./groupDelivery');

const PORT = 3000;
const app = express();

// Send the phones the pages inside the "public" folder
app.use(express.static(path.join(__dirname, 'public')));

// Turn on Protocol B (HTTP polling)
httpPolling.setup(app);

// Send new groups and group messages to the members on Protocol A
groupDelivery.setup();

// The stats page asks this address for the latest numbers every second
app.get('/api/stats', (req, res) => {
  res.json(stats.getStats(httpPolling.allOnline().length));
});

// One server for both the web pages and the live connections
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

// Every 5 seconds, remove phones that stopped answering
startCheck(wss);

// Protocol A: runs every time a phone opens a live connection
wss.on('connection', (socket) => {
  let name = null;

  socket.on('message', (data) => {
    // Ignore broken messages instead of crashing
    let msg;
    try {
      msg = JSON.parse(data);
    } catch {
      return;
    }

    // First message from a phone says who it is and the last message number it has
    if (msg.type === 'JOIN') {
      name = msg.name;
      connections.add(name, socket);
      console.log(name + ' connected. Online: ' + connections.count());
      sendOnlineList();

      // Tell this phone which groups it is in, before the messages below that may belong to them
      connections.sendTo(name, { type: 'GROUPS', groups: groups.forUser(name) });

      // Send this phone everything it missed while it was offline
      // (one-to-one messages and messages from its groups)
      const missed = messages.since(name, msg.lastSeq || 0);
      for (const m of missed) {
        connections.sendTo(name, { type: 'MSG', ...m });
      }
    }

    // A phone wants to make a group. groups.js checks the rules, and groupDelivery.js
    // then tells every member (including this phone) with a GROUP message.
    if (msg.type === 'CREATE_GROUP' && name) {
      try {
        groups.create(name, msg.groupName, msg.members);
      } catch (error) {
        connections.sendTo(name, { type: 'ERROR', error: error.message });
      }
    }

    // A chat message: save it, confirm it, then deliver it
    if (msg.type === 'MSG' && name) {
      // Old pages don't send an id, so make one for them
      const id = msg.id || (name + '-' + Date.now() + '-' + Math.random());

      // A message to a group's id is a group message, anything else is one-to-one
      const toGroup = !!groups.get(msg.to);
      let saved;
      try {
        saved = toGroup
          ? messages.saveGroup(id, name, msg.to, msg.text)
          : messages.save(id, name, msg.to, msg.text);
      } catch (error) {
        // The sender is not in that group: don't save it and don't confirm it
        connections.sendTo(name, { type: 'ERROR', id: id, error: error.message });
        return;
      }

      // Tell the sender we got it (even if it was a repeat) so it stops resending
      connections.sendTo(name, { type: 'ACK', id: id });

      // We already have this message, so don't deliver it again
      if (!saved) {
        console.log('Duplicate ignored: ' + id);
        return;
      }

      stats.countMessage(data.length);
      if (toGroup) {
        // groupDelivery.js has already sent it to the members who are online
        console.log(name + ' -> ' + groups.get(msg.to).name + ' (group)');
      } else {
        const delivered = connections.sendTo(msg.to, { type: 'MSG', ...saved });
        console.log(name + ' -> ' + msg.to + (delivered ? ' (delivered)' : ' (saved, not online)'));
      }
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

// Tell every Protocol A phone who is online on either protocol
function sendOnlineList() {
  connections.sendToAll({ type: 'ONLINE', users: httpPolling.allOnline() });
}

server.listen(PORT, '0.0.0.0', () => {
  console.log('Server running on port ' + PORT);
});