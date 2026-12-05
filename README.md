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

You need Node.js installed on the laptop, and the laptop and phones need to be on the same Wi-Fi.

1. Go to the server folder and install the packages (only the first time):
```
cd server
npm install
```
(If PowerShell blocks npm, use `npm.cmd install`)

2. Start the server:
```
node index.js
```
You should see "Server running on port 3000". Don't close this window.

3. Get the laptop's IP address:
```
ipconfig | findstr IPv4
```

4. On the phones open `http://<laptop IP>:3000` (for example http://192.168.1.4:3000)

Stats page: `http://<laptop IP>:3000/stats.html`
Latency test: `http://<laptop IP>:3000/latency.html`

If the phone can't open the page, allow Node.js in Windows Firewall (private networks). Some hotspots also block devices from talking to each other, so try a different network.

## Message types

| Type | Sent by | Fields |
| --- | --- | --- |
| JOIN | phone | name |
| MSG | phone | to, text |
| MSG | server | from, text |
| ONLINE | server | users (list of who is online) |

## Report

The PDF report will be added here.
