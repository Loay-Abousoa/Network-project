# Networks Project

A chat app that works on a local Wi-Fi network. The laptop runs the server and the phones open the chat from the browser, so nothing needs to be installed on the phones.

## Team

| Name | ID | Part |
| --- | --- | --- |
| Loay Abouosa | 64-6324 | Server and protocols |
| Mohamed Ayman | 58-3421 | Group chat |
| Mohab Bassem | 64-19280 | Phone app / UI |
| Nour EL Sayes | 61-3661 | Accounts and saved chat history |

## Files

```
server/
  index.js              main server file (Protocol A: WebSocket)
  httpPolling.js        Protocol B: HTTP long polling
  connections.js        keeps track of who is online and sends messages to them
  checkIfConnected.js   checks every 5 seconds if each phone is still connected
  messages.js           saves every message and gives each one a number (seq)
  auth.js               sign up, log in and log out
  db.js                 opens the database (chat.db)
  stats.js              counts messages for the stats page
  groups.js             keeps the chat groups and the rules for making one
  groupDelivery.js      sends new groups and group messages to members on Protocol A
  public/
    index.html          the chat app (login screen and chats)
    app.js              everything the chat app does
    style.css           how the chat app looks
    stats.html          live stats page
    latency.html        latency test page
    group-latency.html  one-to-one vs group latency test page
```

## How to run

### First time only

1. Install Node.js from nodejs.org.

2. Download the project:
```
git clone https://github.com/Loay-Abousoa/Network-project.git
```

3. Go into the server folder:
```
cd Network-project\server
```

4. Install the packages:
```
npm install
```
Wait until it says "added ... packages".
If you get an error, type `npm.cmd install` instead.

### Every time

1. Open PowerShell and go to the server folder:
```
cd Network-project\server
```

2. Start the server:
```
node index.js
```
Leave this window open.

3. Open a new PowerShell window and get the laptop's IP:
```
ipconfig | findstr IPv4
```

4. On each phone (same Wi-Fi as the laptop), open:
`http://<laptop IP>:3000`
For example: http://192.168.1.4:3000

5. The first time, type a username and password and press **Sign up**. After that, use **Log in**.

Stats page: `http://<laptop IP>:3000/stats.html`
Latency test: `http://<laptop IP>:3000/latency.html`
Group latency test: `http://<laptop IP>:3000/group-latency.html` (uses test names with no accounts)

If the phone can't open the page, allow Node.js in Windows Firewall.
## Message types

| Type | Sent by | Fields |
| --- | --- | --- |
| JOIN | phone | token (from logging in), lastSeq |
| MSG | phone | id, to, text |
| MSG | server | id, seq, from, to, text, time |
| ACK | server | id (the server got and saved the message) |
| ONLINE | server | users (who is online), everyone (everyone with an account) |
| AUTH_ERROR | server | error (the token is wrong, log in again) |

## Accounts and saved messages

- Sign up with a username and password, then log in. Passwords are saved hashed with bcrypt, never as plain text.
- Logging in gives the phone a token. The phone sends it with `JOIN` (Protocol A) and in the `Authorization` header (Protocol B), so the server knows who it is.
- Everything is saved in `chat.db` (SQLite): accounts, messages and groups. Restarting the server loses nothing, and logging in on another phone shows the old chats.
- The contact list is everyone who has an account.

| Route | What it does |
| --- | --- |
| `POST /auth/register` | username, password: make an account |
| `POST /auth/login` | username, password: get a token |
| `POST /auth/logout` | token in `Authorization`: end the login |
| `GET /api/users` | everyone who has an account |

## Group chat

### What it does

- Anyone can make a group from the "+ New group" button: a name and at least 2 other people, so 3 members with the creator.
- A message sent to a group reaches every member straight away, on either protocol (members can mix WebSocket and HTTP polling).
- A member who was offline gets the group messages they missed, once each, as soon as they are back.
- Each group has its own chat log with the sender's name on every message. Group messages never appear in one-to-one chats.

### How it works

- **Rules (`groups.js`):** a group needs a name (up to 40 characters) and at least 3 different known members including its creator. Its id looks like `group-1`, so it can never equal a person's name.
- **One copy per message, not one per member:** a group message is saved once in `messages.js` with `to` set to the group id and `group: true`. Who may see it is looked up from the group's member list when it is read. It uses the same `seq` numbers as one-to-one messages, so the existing catch-up (`lastSeq` on `JOIN`, `since` on a poll) works for groups without a second mechanism.
- **Protocol A (WebSocket):** `groupDelivery.js` pushes `GROUP` and `MSG` to the members who are online, except the sender. On `JOIN` a phone gets a `GROUPS` list first, then its missed messages.
- **Protocol B (HTTP polling):** every poll answer carries the phone's groups, and a waiting poll is answered straight away when a group message (for every member except the sender) or a new group (for every member) arrives. A poll can add `&groups=<count>` so a phone that missed a brand-new group hears about it at once.
- **Exactly once:** the server ignores a message id it already has (and still sends an `ACK`), it only sends messages with `seq` above the phone's `lastSeq`, and the phone skips ids it has already shown.
- **Only members can send:** the server refuses anyone else (`ERROR` on Protocol A, HTTP 403 on Protocol B).
- **Phone:** a group's id is used as the contact id of its chat, the same way a person's name is, which keeps its messages apart from one-to-one chats.

| Type | Sent by | Fields |
| --- | --- | --- |
| CREATE_GROUP | phone (Protocol A) | groupName, members (the other people) |
| GROUP | server | group: id, name, members, createdBy |
| GROUPS | server | groups (every group the phone is in, sent on JOIN) |
| MSG | phone | id, to = group id, text |
| MSG | server | id, seq, from, to = group id, group: true, text, time |
| ERROR | server | error (and the message id if a chat message was refused) |

Protocol B: `POST /api/groups` with `groupName, members`; `POST /api/send` with `to` = group id; `GET /api/poll` answers include `groups`.

### Known limits

- Members cannot be added or removed, and a group cannot be renamed, left or deleted.
- If the server refuses a message (sender not in the group) the phone only logs it. The app never offers a group the user is not in, so this should not happen.

### Metric 3: one-to-one vs group message latency

- **Test:** `group-latency.html` sends 1 warm-up and then 20 messages of 50 characters. One-to-one goes to 1 receiver, group goes to a group of 3 (2 receivers). A group message counts as arrived when its last receiver has it. Each protocol was tested on its own.
- **Setup:** the sender and receivers are all in one browser page on the laptop (localhost), so one clock times everything. No Wi-Fi was involved.

| Protocol | One-to-one avg | Group avg | Group / one-to-one | Lost |
| --- | --- | --- | --- | --- |
| A (WebSocket) | 0.5 ms | 0.5 ms | 0.99x | 0 of 20, 0 of 20 |
| B (HTTP polling) | 4.1 ms | 5.5 ms | 1.33x | 0 of 20, 0 of 20 |

- **More detail:** Protocol A median 0.5 / 0.5 ms, max 0.6 / 0.6 ms. Protocol B median 4.1 / 5.2 ms, max 4.9 / 7.9 ms. A second run gave A 0.4 / 0.4 ms and B 3.7 / 5.0 ms.
- **Why:** on Protocol A the server writes the same message to each member's open socket at the same moment, so a second receiver adds nothing we can measure. On Protocol B each member gets its own HTTP response, and the group time is the slowest of them, so a group message takes about a third longer.
- **Limit:** these are laptop-only numbers. They show how the two kinds compare, but on phones over Wi-Fi the times will be higher and the distance to the access point will matter. They have not been measured on phones yet.

## Report

[Networks_Project_Report.pdf](Networks_Project_Report.pdf)

