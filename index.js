const express = require('express');
const http = require('http');
const app = express();
const cors = require('cors');
require('dotenv').config({ path: './.env' });
const SessionStore = require('./utils/sessionStore');
const MessageStore = require('./utils/messageStore');

// Redis setup
const { createAdapter } = require('@socket.io/redis-adapter');
const { createClient } = require('ioredis');

const redisHost = process.env.REDIS_HOST || 'localhost';
const redisPort = process.env.REDIS_PORT || 6379;

const pubClient = createClient({ host: redisHost, port: redisPort });
const subClient = pubClient.duplicate();

const URL = process.env.REACT_URL;
app.use(cors());

const httpServer = http.createServer(app);

const io = require('socket.io')(httpServer, {
	cors: {
		origin: URL,
	},
	adapter: require('socket.io-redis')({
		pubClient: pubClient,
		subClient: pubClient.duplicate(),
	}),
});

const sessionStore = new SessionStore(pubClient);
const messageStore = new MessageStore(pubClient);

io.adapter(createAdapter(pubClient, subClient));

const checkSession = async (socket) => {
	const sessionID = socket.handshake.auth.sessionID;
	if (sessionID) {
		const session = await sessionStore.findSession(sessionID);
		if (session) {
			socket.sessionID = sessionID;
			socket.username = session.username;
			socket.userID = session.userID;
		}
	}
	return sessionID;
};

const { v4: uuidv4 } = require('uuid');
const { setupWorker } = require('@socket.io/sticky');
io.use(async (socket, next) => {
	const sessionFound = await checkSession(socket);
	if (!sessionFound || sessionFound === 'undefined') {
		const username = socket.handshake.auth.username;
		if (!username) {
			return next(new Error('Invalid username'));
		}

		const newSessionID = uuidv4();
		const userID = uuidv4();

		socket.sessionID = newSessionID;
		socket.userID = userID;
		socket.username = username;

		await sessionStore.saveSession(newSessionID, {
			userID,
			username,
			connected: true,
		});
		next();
	} else {
		await sessionStore.saveSession(sessionFound, {
			userID: socket.userID,
			username: socket.username,
			connected: true,
		});
		next();
	}
});

io.on('connection', async (socket) => {
	console.log(`New user connected: ${socket.username}`);

	socket.emit('session', {
		sessionID: socket.sessionID,
		userID: socket.userID,
		username: socket.username,
	});
	const allSessions = await sessionStore.findAllSessions();
	const connectedUsers = allSessions
		.filter((session) => session.connected)
		.map((session) => session.username);

	io.emit('user list', connectedUsers);

	const messagesInStore = await messageStore.getMessages();
	if (messagesInStore.length > 0) {
		socket.emit('render', messagesInStore);
	}

	socket.on('send message', async (message) => {
		const time = new Date();
		const newMessage = {
			content: message.content,
			from: socket.sessionID,
			username: socket.username,
			timestamp: time.toLocaleTimeString(),
		};
		io.emit('receive message', newMessage);
		await messageStore.saveMessage(newMessage);
	});

	socket.on('delete message', async (index) => {
		const success = await messageStore.deleteMessage(index);
		if (success) {
			const updatedMessages = await messageStore.getMessages();
			io.emit('render', updatedMessages);
		}
	});

	socket.on('disconnect', async () => {
		// connectedUsers = connectedUsers.filter((u) => u !== socket.username);
		const session = await sessionStore.findSession(socket.sessionID);
		if (session) {
			await sessionStore.saveSession(socket.sessionID, {
				userID: socket.userID,
				username: socket.username,
				connected: false,
			});
		}

		const allSessions = await sessionStore.findAllSessions();
		const connectedUsers = allSessions
			.filter((session) => session.connected)
			.map((session) => session.username);

		io.emit('user list', connectedUsers);
		console.log(`User disconnected: ${socket.username}`);
	});
});

setupWorker(io);
