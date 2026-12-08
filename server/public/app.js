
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
    // 1. ACCOUNTS
    // =========================================

    // Everyone who has an account (the server sends this list after we log in)
    let USERS = [];


    // =========================================
    // 2. HTML ELEMENTS
    // =========================================

    const elements = {
        loginView: document.getElementById("loginView"),
        chatView: document.getElementById("chatView"),

        loginForm: document.getElementById("loginForm"),
        displayName: document.getElementById("displayName"),
        password: document.getElementById("password"),
        signupButton: document.getElementById("signupButton"),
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
        disconnectButton: document.getElementById("disconnectButton"),

        newGroupButton: document.getElementById("newGroupButton"),
        groupDialog: document.getElementById("groupDialog"),
        groupForm: document.getElementById("groupForm"),
        groupName: document.getElementById("groupName"),
        groupMembers: document.getElementById("groupMembers"),
        groupError: document.getElementById("groupError"),
        groupCancel: document.getElementById("groupCancel"),
        groupCreate: document.getElementById("groupCreate")
    };


    // =========================================
    // 3. APPLICATION STATE
    // =========================================

    let myName = "";
    let protocol = "A";

    // The login token the server gave us, sent with everything so it knows who we are
    let token = "";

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

    // Groups we are in: group id -> { id, name, members, createdBy }
    // A group's id is used as the "contact" for its chat, the same way a person's name is
    const groups = new Map();

    // True after we asked for a new group, so we open it as soon as it arrives
    let openNewGroup = false;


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

    // Is this chat a group (and not a person)?
    function isGroup(id) {
        return groups.has(id);
    }

    function getFirstName(name) {
        return name.split(" ")[0];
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

        // For a group, show who is in it instead of Online / Offline
        if (isGroup(activeContact)) {
            elements.chatSubtitle.textContent =
                groups.get(activeContact).members
                    .map(getFirstName)
                    .join(", ");

            return;
        }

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

    // Build one row of the contact list (used for people and for groups).
    // online is true/false for a person, and null for a group (groups have no online dot).
    function createContactItem(id, title, previewText, online) {
        const button = document.createElement("button");

        button.type = "button";

        button.className = "contact-item";

        if (activeContact === id) {
            button.classList.add("active");
        }

        const avatar = document.createElement("div");

        avatar.className = "avatar";

        if (online === null) {
            avatar.classList.add("group-avatar");
        }

        avatar.textContent = getInitials(title);

        const info = document.createElement("div");

        info.className = "contact-info";

        const name = document.createElement("strong");

        name.textContent = title;

        const preview = document.createElement("span");

        preview.textContent = previewText;

        info.append(name, preview);

        button.append(avatar, info);

        if (online !== null) {
            const status = document.createElement("span");

            status.className = "contact-status";

            if (online) {
                status.classList.add("online");
            }

            button.appendChild(status);
        }

        button.addEventListener("click", () => {
            openChat(id);
        });

        return button;
    }

    function renderContacts() {
        elements.contactList.replaceChildren();

        // Everyone with an account, plus anyone we already have a one-to-one chat with
        const contacts = [...new Set([...USERS, ...conversations.keys()])]
            .filter(name => name !== myName && !groups.has(name) && !name.startsWith("group-"));

        contacts.forEach(name => {
            const conversation = getConversation(name);

            const lastMessage =
                conversation[conversation.length - 1];

            const preview = lastMessage
                ? lastMessage.text.replace(/\s+/g, " ")
                : "Start a conversation";

            elements.contactList.appendChild(
                createContactItem(name, name, preview, isOnline(name))
            );
        });

        if (groups.size === 0) return;

        const heading = document.createElement("div");

        heading.className = "contact-section";
        heading.textContent = "GROUPS";

        elements.contactList.appendChild(heading);

        groups.forEach(group => {
            const conversation = getConversation(group.id);

            const lastMessage =
                conversation[conversation.length - 1];

            // In a group, say who wrote the last message
            let preview = "No messages yet";

            if (lastMessage) {
                const who = lastMessage.from === myName
                    ? "You"
                    : getFirstName(lastMessage.from);

                preview = who + ": " +
                    lastMessage.text.replace(/\s+/g, " ");
            }

            elements.contactList.appendChild(
                createContactItem(group.id, group.name, preview, null)
            );
        });
    }


    // =========================================
    // 8. OPEN A CONVERSATION
    // =========================================

    function openChat(name) {
        // "name" is a person's name, or the id of a group we are in
        const group = groups.get(name);

        if (!group && (name === myName || name.startsWith("group-"))) {
            return;
        }

        activeContact = name;

        elements.chatEmpty.hidden = true;
        elements.chatActive.hidden = false;

        const title = group ? group.name : name;

        elements.chatTitle.textContent = title;

        elements.contactAvatar.textContent = getInitials(title);

        elements.contactAvatar.classList.toggle("group-avatar", !!group);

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

            // In a group, show who sent each message from someone else
            if (isGroup(activeContact) && !outgoing) {
                const sender = document.createElement("div");

                sender.className = "message-sender";
                sender.textContent = message.from;

                row.append(sender);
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

        // A message to a group id is a group message. It goes in that
        // group's chat, never in a one-to-one chat.
        const group = groups.get(message.to);

        // A group message for a group we don't know about
        // (the server always tells us about a group before its messages)
        if (message.group === true && !group) {
            return;
        }

        if (group) {
            if (!group.members.includes(myName) ||
                !group.members.includes(message.from) ||
                typeof message.text !== "string") {
                return;
            }
        } else {
            if (typeof message.from !== "string" ||
                typeof message.to !== "string" ||
                typeof message.text !== "string") {
                return;
            }

            if (message.from !== myName && message.to !== myName) {
                return;
            }
        }

        const contact = group
            ? group.id
            : message.from === myName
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
                token: token,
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

            // Our login is not valid any more: go back to the login screen
            if (message.type === "AUTH_ERROR") {
                logOutWithMessage("Please log in again.");
                return;
            }

            if (message.type === "ONLINE") {
                updateEveryone(message.everyone);
                updateOnlineUsers(message.users);
            }

            // Our groups (sent when we join) and new groups
            if (message.type === "GROUPS") {
                syncGroups(message.groups);
            }

            if (message.type === "GROUP") {
                addGroup(message.group);
            }

            if (message.type === "ERROR") {
                handleServerError(message);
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
                    "/api/poll?since=" + lastSeq +
                    // How many groups we know, so the server answers
                    // straight away if we are in a new one
                    "&groups=" + groups.size;

                const response = await fetch(url, {
                    method: "GET",
                    headers: {
                        "Authorization": token
                    },
                    signal: controller.signal
                });

                // Our login is not valid any more: go back to the login screen
                if (response.status === 401) {
                    logOutWithMessage("Please log in again.");
                    return;
                }

                if (!response.ok) {
                    throw new Error("Polling request failed: " +
                        response.status);
                }

                const data = await response.json();

                if (!sessionActive || protocol !== "B") return;

                setConnectionStatus(true, "Connected - HTTP Polling");

                updateEveryone(data.everyone);

                updateOnlineUsers(data.users || []);

                // Groups first, so group messages below have a group to go in
                syncGroups(data.groups);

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
                    "Content-Type": "application/json",
                    "Authorization": token
                },

                body: JSON.stringify({
                    id: message.id,
                    to: message.to,
                    text: message.text
                })
            });

            // Our login is not valid any more: go back to the login screen
            if (response.status === 401) {
                logOutWithMessage("Please log in again.");
                return;
            }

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

    // Log in, or make a new account first and then log in (isNewAccount = true)
    async function login(isNewAccount) {
        const username = elements.displayName.value.trim();
        const password = elements.password.value;

        if (!username || !password) {
            elements.loginError.textContent =
                "Enter your username and password.";

            return;
        }

        elements.loginError.textContent = "";
        elements.connectButton.disabled = true;
        elements.signupButton.disabled = true;

        let account;

        try {
            if (isNewAccount) {
                await postJson("/auth/register", {
                    username: username,
                    password: password
                });
            }

            account = await postJson("/auth/login", {
                username: username,
                password: password
            });

            // Everyone who has an account, for the contact list
            const response = await fetch("/api/users");
            updateEveryone(await response.json());

        } catch (error) {
            elements.loginError.textContent = error.message;
            return;

        } finally {
            elements.connectButton.disabled = false;
            elements.signupButton.disabled = false;
        }

        // The password is not needed any more after logging in
        elements.password.value = "";

        token = account.token;
        startSession(account.username);
    }

    // Send JSON to the server and return its answer, or throw an Error with the server's message
    async function postJson(url, body) {
        let response;

        try {
            response = await fetch(url, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(body)
            });
        } catch (error) {
            throw new Error("Can't reach the server. Check the Wi-Fi.");
        }

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || "Something went wrong.");
        }

        return data;
    }

    // Keep the list of everyone who has an account up to date
    function updateEveryone(list) {
        if (!Array.isArray(list)) return;

        USERS = list.filter(name => typeof name === "string");

        if (sessionActive) {
            renderContacts();
        }
    }

    // Start chatting after logging in
    function startSession(username) {
        myName = username;
        protocol = elements.protocolSelect.value;

        // Start a clean local session.
        lastSeq = 0;
        activeContact = null;

        onlineUsers.clear();
        conversations.clear();
        shownMessages.clear();
        outbox.clear();
        groups.clear();
        openNewGroup = false;
        closeGroupDialog();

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

    // Go back to the login screen and show why
    function logOutWithMessage(text) {
        disconnect();
        elements.loginError.textContent = text;
    }

    function disconnect() {
        // Tell the server this login is finished
        if (token) {
            fetch("/auth/logout", {
                method: "POST",
                headers: {
                    "Authorization": token
                }
            }).catch(() => {});
        }

        token = "";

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
        groups.clear();
        openNewGroup = false;
        closeGroupDialog();

        lastSeq = 0;

        elements.chatView.hidden = true;
        elements.loginView.hidden = false;

        elements.password.value = "";
        elements.loginError.textContent = "";

        elements.chatView.classList.remove("mobile-chat-open");
    }


    // =========================================
    // 18. GROUPS
    // =========================================

    // Remember a group (a new one, or one the server tells us about)
    function addGroup(group) {
        if (!group ||
            typeof group.id !== "string" ||
            typeof group.name !== "string" ||
            !Array.isArray(group.members)) {
            return;
        }

        groups.set(group.id, {
            id: group.id,
            name: group.name,
            members: group.members,
            createdBy: group.createdBy
        });

        renderContacts();
        updateChatStatus();

        // A group we just made: close the dialog and open its chat
        if (openNewGroup && group.createdBy === myName) {
            openNewGroup = false;
            closeGroupDialog();
            openChat(group.id);
        }
    }

    // The server sent the list of groups we are in: add the ones we don't have yet
    function syncGroups(list) {
        if (!Array.isArray(list)) return;

        list.forEach(group => {
            if (group && !groups.has(group.id)) {
                addGroup(group);
            }
        });
    }

    // Protocol A: the server refused something
    function handleServerError(message) {
        // A chat message that was refused: the group chat only offers
        // groups we are in, so this should not happen
        if (message.id) {
            console.error("Message refused:", message.error);
            return;
        }

        // Otherwise it is the group we tried to make
        if (!elements.groupDialog.hidden) {
            elements.groupError.textContent =
                message.error || "Could not create the group.";

            elements.groupCreate.disabled = false;
            openNewGroup = false;
        }
    }

    function openGroupDialog() {
        elements.groupName.value = "";
        elements.groupError.textContent = "";
        elements.groupCreate.disabled = false;

        // One checkbox for each other person
        elements.groupMembers.replaceChildren();

        USERS.filter(name => name !== myName).forEach(name => {
            const option = document.createElement("label");

            option.className = "member-option";

            const box = document.createElement("input");

            box.type = "checkbox";
            box.value = name;

            const text = document.createElement("span");

            text.textContent = name;

            option.append(box, text);

            elements.groupMembers.appendChild(option);
        });

        elements.groupDialog.hidden = false;
        elements.groupName.focus();
    }

    function closeGroupDialog() {
        elements.groupDialog.hidden = true;
        elements.groupCreate.disabled = false;
    }

    // Ask the server to make the group the user filled in
    async function createGroup() {
        const groupName = elements.groupName.value.trim();

        const members = [
            ...elements.groupMembers.querySelectorAll("input:checked")
        ].map(box => box.value);

        if (!groupName) {
            elements.groupError.textContent = "Give the group a name.";
            return;
        }

        // The server also checks this: 3 members in total, counting us
        if (members.length < 2) {
            elements.groupError.textContent =
                "Pick at least 2 people. A group needs 3 members including you.";
            return;
        }

        elements.groupError.textContent = "";

        if (protocol === "A") {
            if (!socket || socket.readyState !== WebSocket.OPEN) {
                elements.groupError.textContent =
                    "Not connected. Try again when you are connected.";
                return;
            }

            // The server answers with GROUP (we open it) or ERROR
            elements.groupCreate.disabled = true;
            openNewGroup = true;

            socket.send(JSON.stringify({
                type: "CREATE_GROUP",
                groupName: groupName,
                members: members
            }));

            return;
        }

        // Protocol B: an ordinary HTTP request
        elements.groupCreate.disabled = true;

        try {
            const response = await fetch("/api/groups", {
                method: "POST",

                headers: {
                    "Content-Type": "application/json",
                    "Authorization": token
                },

                body: JSON.stringify({
                    groupName: groupName,
                    members: members
                })
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.error || "Could not create the group.");
            }

            openNewGroup = true;
            addGroup(data.group);

        } catch (error) {
            elements.groupError.textContent = error.message;
            elements.groupCreate.disabled = false;
        }
    }


    // =========================================
    // 19. EVENT LISTENERS
    // =========================================

    elements.loginForm.addEventListener("submit", event => {
        event.preventDefault();
        login(false);
    });

    elements.signupButton.addEventListener("click", () => {
        login(true);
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

    elements.newGroupButton.addEventListener("click", () => {
        openGroupDialog();
    });

    elements.groupForm.addEventListener("submit", event => {
        event.preventDefault();
        createGroup();
    });

    elements.groupCancel.addEventListener("click", () => {
        openNewGroup = false;
        closeGroupDialog();
    });

    // Tapping the dark area around the dialog closes it too
    elements.groupDialog.addEventListener("click", event => {
        if (event.target === elements.groupDialog) {
            openNewGroup = false;
            closeGroupDialog();
        }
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
    // 20. INITIAL STATE
    // =========================================

    elements.chatView.hidden = true;
    elements.loginView.hidden = false;

})();
