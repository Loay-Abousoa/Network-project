# Networks Project

A chat app that works on a local Wi-Fi network. The laptop runs the server and the phones open the chat from the browser, so nothing needs to be installed on the phones.

## Team

| Name | ID | Part |
| --- | --- | --- |
| Loay Abouosa | 64-6324 | Server (connections, sending messages to the right phone, disconnects, stats page) |
| Mohamed Ayman | | Protocols |
| Mohab Bassem | | Phone app / UI |
| Nour EL Sayes | | Extra features |

## Files

```
server/
  index.js              main server file
  connections.js        keeps track of who is online and sends messages to them
  checkIfConnected.js   checks every 5 seconds if each phone is still connected
  stats.js              counts messages for the stats page
  public/
    index.html          test page for connecting and sending messages
    stats.html          live stats page
    latency.html        latency test page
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
cd $HOME\Documents\Network-project\server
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

Stats page: `http://<laptop IP>:3000/stats.html`
Latency test: `http://<laptop IP>:3000/latency.html`

If the phone can't open the page, allow Node.js in Windows Firewall.
## Message types

| Type | Sent by | Fields |
| --- | --- | --- |
| JOIN | phone | name |
| MSG | phone | to, text |
| MSG | server | from, text |
| ONLINE | server | users (list of who is online) |

## Report

The PDF report will be added here.
