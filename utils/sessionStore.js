class SessionStore {
	constructor(client) {
		this.client = client;
		this.sessionTTL = 24 * 60 * 60;
	}

	async saveSession(id, { userID, username, connected }) {
		await this.client
			.multi()
			.hset(`session:${id}`, {
				userID,
				username,
				connected: connected ? 'true' : 'false',
			})
			.expire(`session:${id}`, this.sessionTTL)
			.exec();
	}

	async findSession(id) {
		const result = await this.client.hmget(
			`session:${id}`,
			'userID',
			'username',
			'connected'
		);

		return result && result[0]
			? {
					userID: result[0],
					username: result[1],
					connected: result[2] === 'true',
			  }
			: undefined;
	}

	async findAllSessions() {
		const keys = new Set();
		let nextIndex = 0;

		do {
			const [nextIndexAsStr, results] = await this.client.scan(
				nextIndex,
				'MATCH',
				'session:*',
				'COUNT',
				'100'
			);

			nextIndex = parseInt(nextIndexAsStr, 10);
			results.forEach((key) => keys.add(key));
		} while (nextIndex !== 0);

		if (keys.size === 0) return [];

		const pipeline = this.client.pipeline();
		Array.from(keys).forEach((key) =>
			pipeline.hmget(key, 'userID', 'username', 'connected')
		);

		const results = await pipeline.exec();
		return results
			.map(([err, session]) => {
				if (err) return undefined;

				return {
					userID: session[0],
					username: session[1],
					connected: session[2] === 'true',
				};
			})
			.filter((session) => session !== undefined);
	}
}

module.exports = SessionStore;


// const sessionStore = {
// 	sessions: {},

// 	findSession(sessionID) {
// 		return this.sessions[sessionID];
// 	},

// 	saveSession(sessionID, session) {
// 		this.sessions[sessionID] = session;
// 	},
// };

// const messageStore = {
// 	storedMessages: [],

// 	saveMessage(message) {
// 		this.storedMessages.push(message);
// 	},

// 	getMessages() {
// 		return [...this.storedMessages];
// 	},
// };