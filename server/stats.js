// Keeps the live numbers for the stats page

let totalMessages = 0;
const recent = []; // one entry per message from the last 10 seconds

// Called every time a chat message goes through the server
function countMessage(bytes) {
  recent.push({ time: Date.now(), bytes: bytes });
  totalMessages++;
}

// Works out the numbers using the last 10 seconds (so the numbers don't jump to 0 between messages)
function getStats(phonesConnected) {
  const tenSecondsAgo = Date.now() - 10000;
  while (recent.length > 0 && recent[0].time < tenSecondsAgo) {
    recent.shift(); // forget messages older than 10 seconds
  }

  let bytes = 0;
  for (const msg of recent) bytes += msg.bytes;

  return {
    phonesConnected: phonesConnected,
    messagesPerSecond: (recent.length / 10).toFixed(1),
    bytesPerSecond: Math.round(bytes / 10),
    totalMessages: totalMessages
  };
}

module.exports = { countMessage, getStats };