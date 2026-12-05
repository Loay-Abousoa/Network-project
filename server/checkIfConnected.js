// Checks every few seconds that each phone is still connected.
// A phone in airplane mode never says goodbye, so without this the server would think it is still online forever

const checkEveryMs = 5000; // 5 seconds

function startCheck(wss) {
  // When a phone connects, mark it connected, and again every time it answers a ping
  wss.on('connection', (socket) => {
    socket.isConnected = true;
    socket.on('pong', () => { socket.isConnected = true; });
  });

  setInterval(() => {
    for (const socket of wss.clients) {
      if (!socket.isConnected) {
        // No answer since the last check: cut it off
        // (this triggers the 'close' event in index.js)
        socket.terminate();
        continue;
      }
      socket.isConnected = false;
      socket.ping(); // the browser answers this automatically
    }
  }, checkEveryMs);
}

module.exports = { startCheck };