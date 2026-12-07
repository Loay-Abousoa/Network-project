
"use strict";

/*
 * NETWORK CHAT
 * Person 3 - Phone Application / User Interface
 *
 * Protocol A: WebSocket
 * Protocol B: HTTP Long Polling
 *
 * Compatible with the existing CSEN 503 server.
 */

(() => {
    // =========================================
    // 1. TEAM MEMBERS
    // =========================================

    const USERS = [
        "Loay Abouosa",
        "Mohamed Ayman",
        "Mohab Bassem",
        "Nour EL Sayes"
    ];


    // =========================================
    // 2. HTML ELEMENTS
    // =========================================

    const elements = {
        loginView: document.getElementById("loginView"),
        chatView: document.getElementById("chatView"),

        loginForm: document.getElementById("loginForm"),
        displayName: document.getElementById("displayName"),
        protocolSelect: document.getElementById("protocol"),
        loginError: document.getElementById("loginError"),
        connectButton: document.getElementById("connectButton"),

        myName: document.getElementById("myName"),
        myAvatar: document.getElementById("myAvatar"),
        connectionStatus: document.getElementById("connectionStatus"),
        connectionDot: document.getElementById("connectionDot"),

        onlineCount: document.getElementById("onlineCount"),
        contactList: document.getElementById("contactList"),
        protocolBadge: document.getElementById("protocolBadge"),

        chatEmpty: document.getElementById("chatEmpty"),
        chatActive: document.getElementById("chatActive"),

        chatTitle: document.getElementById("chatTitle"),
        chatSubtitle: document.getElementById("chatSubtitle"),
        contactAvatar: document.getElementById("contactAvatar"),

        messagesList: document.getElementById("messagesList"),
        messageForm: document.getElementById("messageForm"),
        messageInput: document.getElementById("messageInput"),
        sendButton: document.getElementById("sendButton"),

        backButton: document.getElementById("backButton"),
        disconnectButton: document.getElementById("disconnectButton")
    };


    // =========================================
    // 3. APPLICATION STATE
    // =========================================

    let myName = "";
    let protocol = "A";

    let socket = null;
    let pollController = null;
    let reconnectTimer = null;

    let sessionActive = false;
    let lastSeq = 0;

    let activeContact = null;

    const onlineUsers = new Set();

    // Contact name -> array of messages
    const conversations = new Map();

    // Messages already displayed
    const shownMessages = new Set();

    // Messages waiting for server confirmation
    const outbox = new Map();

    // HTTP retry timers
    const retryTimers = new Map();


    // =========================================
    // 4. GENERAL HELPERS
    // =========================================

    function getInitials(name) {
        return name
            .split(" ")
            .filter(Boolean)
            .map(part => part[0])
            .slice(0, 2)
            .join("")
            .toUpperCase();
    }

    function getConversation(name) {
        if (!conversations.has(name)) {
            conversations.set(name, []);
        }

        return conversations.get(name);
    }

    function getTime(timestamp) {
        return new Date(timestamp || Date.now())
            .toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit"
            });
    }

    function sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    function isOnline(name) {
        return onlineUsers.has(name);
    }


    // =========================================
    // 5. CONNECTION STATUS
    // =========================================

    function setConnectionStatus(connected, message) {
        elements.connectionStatus.textContent = message;

        elements.connectionDot.style.background =
            connected ? "#22c55e" : "#ef4444";

        elements.connectionDot.style.boxShadow = connected
            ? "0 0 0 3px #dcfce7"
            : "0 0 0 3px #fee2e2";

        if (activeContact) {
            updateChatStatus();
        }
    }

    function updateChatStatus() {
        if (!activeContact) return;

        elements.chatSubtitle.textContent =
            isOnline(activeContact) ? "Online" : "Offline";
    }


    // =========================================
    // 6. ONLINE USERS
    // =========================================

    function updateOnlineUsers(users) {
        onlineUsers.clear();

        if (Array.isArray(users)) {
            users.forEach(name => {
                if (typeof name === "string") {
                    onlineUsers.add(name);
                }
            });
        }

        elements.onlineCount.textContent =
            onlineUsers.size + " online";

        renderContacts();
        updateChatStatus();
    }


    // =========================================
    // 7. CONTACT LIST
    // =========================================

    function renderContacts() {
        elements.contactList.replaceChildren();

        const contacts = USERS.filter(name => name !== myName);

        contacts.forEach(name => {
            const conversation = getConversation(name);

            const lastMessage =
                conversation[conversation.length - 1];

            const button = document.createElement("button");

            button.type = "button";

            button.className = "contact-item";

            if (activeContact === name) {
                button.classList.add("active");
            }

            const avatar = document.createElement("div");

            avatar.className = "avatar";
            avatar.textContent = getInitials(name);

            const info = document.createElement("div");

            info.className = "contact-info";

            const title = document.createElement("strong");

            title.textContent = name;

            const preview = document.createElement("span");

            if (lastMessage) {
                preview.textContent =
                    lastMessage.text.replace(/\s+/g, " ");
            } else {
                preview.textContent = "Start a conversation";
            }

            info.append(title, preview);

            const status = document.createElement("span");

            status.className = "contact-status";

            if (isOnline(name)) {
                status.classList.add("online");
            }

            button.append(avatar, info, status);

            button.addEventListener("click", () => {
                openChat(name);
            });

            elements.contactList.appendChild(button);
        });
    }


    // =========================================
    // 8. OPEN A CONVERSATION
    // =========================================

    function openChat(name) {
        if (!USERS.includes(name) || name === myName) {
            return;
        }

        activeContact = name;

        elements.chatEmpty.hidden = true;
        elements.chatActive.hidden = false;

        elements.chatTitle.textContent = name;

        elements.contactAvatar.textContent = getInitials(name);

        elements.chatView.classList.add("mobile-chat-open");

        updateChatStatus();

        renderContacts();
        renderMessages();

        elements.messageInput.focus();
    }

    function closeChat() {
        activeContact = null;

        elements.chatActive.hidden = true;
        elements.chatEmpty.hidden = false;

        elements.chatView.classList.remove("mobile-chat-open");

        renderContacts();
    }


    // =========================================
    // 9. MESSAGE DISPLAY
    // =========================================

    function renderMessages() {
        elements.messagesList.replaceChildren();

        if (!activeContact) return;

        const conversation = getConversation(activeContact);

        if (conversation.length === 0) {
            const placeholder = document.createElement("div");

            placeholder.className = "messages-placeholder";
            placeholder.textContent = "No messages yet. Say hello!";

            elements.messagesList.appendChild(placeholder);

            return;
        }

        conversation.forEach(message => {
            const outgoing = message.from === myName;

            const row = document.createElement("div");

            row.className = "message-row";

            if (outgoing) {
                row.classList.add("outgoing");
            }

            const bubble = document.createElement("div");

            bubble.className = "message-bubble";

            // textContent preserves special characters safely.
            // It also prevents user messages from being interpreted as HTML.
            bubble.textContent = message.text;

            const meta = document.createElement("div");

            meta.className = "message-meta";

            const time = document.createElement("span");

            time.textContent = getTime(message.time);

            meta.appendChild(time);

            if (outgoing) {
                const status = document.createElement("span");

                status.className = "message-status";

                status.textContent = outbox.has(message.id)
                    ? "Sending..."
                    : "✓ Sent";

                meta.appendChild(status);
            }

            row.append(bubble, meta);

            elements.messagesList.appendChild(row);
        });

        elements.messagesList.scrollTop =
            elements.messagesList.scrollHeight;
    }


    // =========================================
    // 10. PROCESS A RECEIVED MESSAGE
    // =========================================

    function receiveMessage(message) {
        if (!message || !message.id) return;

        if (Number.isFinite(Number(message.seq))) {
            lastSeq = Math.max(lastSeq, Number(message.seq));
        }

        // A message with a server sequence number has been saved.
        // Confirm any matching outgoing message.
        if (message.seq && message.from === myName && outbox.has(message.id)) {
    
            confirmMessage(message.id);
        }

        // Prevent the same message from appearing twice.
        if (shownMessages.has(message.id)) {
            return;
        }

        if (!USERS.includes(message.from) ||
            !USERS.includes(message.to) ||
            typeof message.text !== "string") {
            return;
        }

        if (message.from !== myName && message.to !== myName) {
            return;
        }

        const contact = message.from === myName
            ? message.to
            : message.from;

        const conversation = getConversation(contact);

        conversation.push({
            id: message.id,
            from: message.from,
            to: message.to,
            text: message.text,
            time: message.time || Date.now(),
            seq: message.seq || 0
        });

        shownMessages.add(message.id);

        renderContacts();

        if (activeContact === contact) {
            renderMessages();
        }
    }


    // =========================================
    // 11. SERVER ACKNOWLEDGEMENT
    // =========================================

    function confirmMessage(id) {
        if (!outbox.has(id)) return;

        outbox.delete(id);

        const timer = retryTimers.get(id);

        if (timer) {
            clearTimeout(timer);
            retryTimers.delete(id);
        }

        renderContacts();

        if (activeContact) {
            renderMessages();
        }
    }


    // =========================================
    // 12. PROTOCOL A - WEBSOCKET
    // =========================================

    function connectWebSocket() {
        if (!sessionActive || protocol !== "A") return;

        clearTimeout(reconnectTimer);

        setConnectionStatus(false, "Connecting...");

        const wsProtocol =
            location.protocol === "https:" ? "wss:" : "ws:";

        const ws = new WebSocket(
            wsProtocol + "//" + location.host
        );

        socket = ws;

        ws.onopen = () => {
            if (socket !== ws || !sessionActive) return;

            setConnectionStatus(true, "Connected - WebSocket");

            // Tell the server who we are and which
            // messages we have already processed.
            ws.send(JSON.stringify({
                type: "JOIN",
                name: myName,
                lastSeq: lastSeq
            }));

            flushOutbox();
        };

        ws.onmessage = event => {
            if (socket !== ws || !sessionActive) return;

            let message;

            try {
                message = JSON.parse(event.data);
            } catch (error) {
                console.error("Invalid server message:", error);
                return;
            }

            if (message.type === "ONLINE") {
                updateOnlineUsers(message.users);
            }

            if (message.type === "ACK") {
                confirmMessage(message.id);
            }

            if (message.type === "MSG") {
                receiveMessage(message);
            }
        };

        ws.onerror = error => {
            console.error("WebSocket error:", error);
        };

        ws.onclose = () => {
            if (socket !== ws) return;

            socket = null;

            if (!sessionActive) return;

            setConnectionStatus(false, "Disconnected - Reconnecting...");

            reconnectTimer = setTimeout(() => {
                connectWebSocket();
            }, 2000);
        };
    }


    // Send messages that are still waiting for confirmation.
    function flushOutbox() {
        if (protocol !== "A" ||
            !socket ||
            socket.readyState !== WebSocket.OPEN) {
            return;
        }

        for (const message of outbox.values()) {
            socket.send(JSON.stringify({
                type: "MSG",
                id: message.id,
                to: message.to,
                text: message.text
            }));
        }
    }


    // =========================================
    // 13. PROTOCOL B - HTTP POLLING
    // =========================================

    async function pollLoop() {
        while (sessionActive && protocol === "B") {

            const controller = new AbortController();

            pollController = controller;

            // Give up on a request that takes longer than the server's 25 second wait
            const timeout = setTimeout(() => controller.abort(), 30000);

            try {
                const url =
                    "/api/poll?name=" +
                    encodeURIComponent(myName) +
                    "&since=" + lastSeq;

                const response = await fetch(url, {
                    method: "GET",
                    signal: controller.signal
                });

                if (!response.ok) {
                    throw new Error("Polling request failed: " +
                        response.status);
                }

                const data = await response.json();

                if (!sessionActive || protocol !== "B") return;

                setConnectionStatus(true, "Connected - HTTP Polling");

                updateOnlineUsers(data.users || []);

                if (Array.isArray(data.messages)) {
                    data.messages.forEach(receiveMessage);
                }

            } catch (error) {

                if (!sessionActive || protocol !== "B") {
                    return;
                }

                // Wait 2 seconds before asking again, so the network has time to come back
                setConnectionStatus(false, "Disconnected - Retrying...");

                console.error("Polling error:", error);

                await sleep(2000);

            } finally {
                clearTimeout(timeout);

                if (pollController === controller) {
                    pollController = null;
                }
            }
        }
    }


    // =========================================
    // 14. SEND USING PROTOCOL B
    // =========================================

    async function sendHttpMessage(message) {
        if (!sessionActive ||
            protocol !== "B" ||
            !outbox.has(message.id)) {
            return;
        }

        try {
            const response = await fetch("/api/send", {
                method: "POST",

                headers: {
                    "Content-Type": "application/json"
                },

                body: JSON.stringify({
                    name: myName,
                    id: message.id,
                    to: message.to,
                    text: message.text
                })
            });

            if (!response.ok) {
                throw new Error("Send failed: " + response.status);
            }

            const result = await response.json();

            if (result.type === "ACK") {
                confirmMessage(result.id);
            }

        } catch (error) {

            if (!outbox.has(message.id) || !sessionActive) {
                return;
            }

            console.error("Message send failed:", error);

            const timer = setTimeout(() => {
                retryTimers.delete(message.id);

                sendHttpMessage(message);
            }, 2000);

            retryTimers.set(message.id, timer);
        }
    }


    // =========================================
    // 15. SEND A MESSAGE
    // =========================================

    function sendMessage() {
        if (!activeContact || !sessionActive) return;

        // Keep the exact text, including spaces and new lines.
        const text = elements.messageInput.value;

        // Reject empty or whitespace-only messages.
        if (!text.trim()) return;

        const id =
            myName + "-" +
            Date.now() + "-" +
            Math.floor(Math.random() * 100000);

        const message = {
            id: id,
            from: myName,
            to: activeContact,
            text: text,
            time: Date.now()
        };

        // Display immediately, without waiting for the server.
        outbox.set(id, message);

        receiveMessage(message);

        elements.messageInput.value = "";
        elements.messageInput.style.height = "auto";

        if (protocol === "A") {

            if (socket && socket.readyState === WebSocket.OPEN) {

                socket.send(JSON.stringify({
                    type: "MSG",
                    id: id,
                    to: activeContact,
                    text: text
                }));

            } else {
                setConnectionStatus(false, "Message queued - Reconnecting...");
            }

        } else {

            sendHttpMessage(message);

        }

        elements.messageInput.focus();
    }


    // =========================================
    // 16. LOGIN
    // =========================================

    function login() {
        const selectedName = elements.displayName.value;

        if (!USERS.includes(selectedName)) {
            elements.loginError.textContent =
                "Please select a valid team member.";

            return;
        }

        myName = selectedName;
        protocol = elements.protocolSelect.value;

        // Start a clean local session.
        lastSeq = 0;
        activeContact = null;

        onlineUsers.clear();
        conversations.clear();
        shownMessages.clear();
        outbox.clear();

        for (const timer of retryTimers.values()) {
            clearTimeout(timer);
        }

        retryTimers.clear();

        elements.myName.textContent = myName;
        elements.myAvatar.textContent = getInitials(myName);

        elements.protocolBadge.textContent =
            protocol === "A" ? "Protocol A - WebSocket" :
                "Protocol B - HTTP Polling";

        elements.loginError.textContent = "";

        elements.loginView.hidden = true;
        elements.chatView.hidden = false;

        elements.chatEmpty.hidden = false;
        elements.chatActive.hidden = true;

        elements.chatView.classList.remove("mobile-chat-open");

        sessionActive = true;

        renderContacts();

        setConnectionStatus(false, "Connecting...");

        if (protocol === "A") {
            connectWebSocket();
        } else {
            pollLoop();
        }
    }


    // =========================================
    // 17. DISCONNECT
    // =========================================

    function disconnect() {
        sessionActive = false;

        clearTimeout(reconnectTimer);
        reconnectTimer = null;

        for (const timer of retryTimers.values()) {
            clearTimeout(timer);
        }

        retryTimers.clear();

        if (pollController) {
            pollController.abort();
            pollController = null;
        }

        if (socket) {
            const oldSocket = socket;
            socket = null;
            oldSocket.close();
        }

        activeContact = null;
        myName = "";

        onlineUsers.clear();
        conversations.clear();
        shownMessages.clear();
        outbox.clear();

        lastSeq = 0;

        elements.chatView.hidden = true;
        elements.loginView.hidden = false;

        elements.displayName.value = "";
        elements.loginError.textContent = "";

        elements.chatView.classList.remove("mobile-chat-open");
    }


    // =========================================
    // 18. EVENT LISTENERS
    // =========================================

    elements.loginForm.addEventListener("submit", event => {
        event.preventDefault();
        login();
    });

    elements.messageForm.addEventListener("submit", event => {
        event.preventDefault();
        sendMessage();
    });

    elements.backButton.addEventListener("click", () => {
        closeChat();
    });

    elements.disconnectButton.addEventListener("click", () => {
        disconnect();
    });


    // Enter sends a message.
    // Shift + Enter creates a new line.
    elements.messageInput.addEventListener("keydown", event => {
        if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            elements.messageForm.requestSubmit();
        }
    });


    // Automatically grow the message input.
    elements.messageInput.addEventListener("input", () => {
        elements.messageInput.style.height = "auto";

        elements.messageInput.style.height =
            Math.min(elements.messageInput.scrollHeight, 130) + "px";
    });


    // Try again when the device regains its network.
    window.addEventListener("online", () => {
        if (!sessionActive) return;

        if (protocol === "A" && !socket) {
            connectWebSocket();
        }

        if (protocol === "B" && pollController) {
            pollController.abort();
        }
    });

    window.addEventListener("offline", () => {
        if (sessionActive) {
            setConnectionStatus(false, "Network unavailable");
        }
    });


    // =========================================
    // 19. INITIAL STATE
    // =========================================

    elements.chatView.hidden = true;
    elements.loginView.hidden = false;

})();
