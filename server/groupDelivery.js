// Protocol A: sends new groups and new group messages to the members who are connected right now.
// Phones on Protocol B get the same things by asking (see httpPolling.js).
// Members who are offline get them when they join again (see messages.since and the JOIN step in index.js).

const groups = require('./groups');
const messages = require('./messages');
const connections = require('./connections');

function setup() {
  // A group was made: tell every member
  groups.onCreate((group) => {
    for (const member of group.members) {
      connections.sendTo(member, { type: 'GROUP', group: group });
    }
  });

  // A group message was saved: send it to every member except the sender
  // (the sender already shows it and gets an ACK, the same as for one-to-one messages)
  messages.onNew((msg) => {
    if (!msg.group) return;
    for (const member of groups.get(msg.to).members) {
      if (member !== msg.from) connections.sendTo(member, { type: 'MSG', ...msg });
    }
  });
}

module.exports = { setup };
