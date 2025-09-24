class MessageStore {
	constructor(client) {
		this.client = client;
		this.conversationTTL = 30 * 24 * 60 * 60;
		this.messageKey = 'chat:message';
	}

	async saveMessage(message) {
		const value = JSON.stringify(message);

		await this.client
			.multi()
			.rpush(this.messageKey, value)
			.expire(this.messageKey, this.conversationTTL)
			.exec();
	}

	async getMessages() {
		const messages = await this.client.lrange(this.messageKey, 0, -1);
		return messages.map((msg) => JSON.parse(msg));
	}

	async deleteMessage(index) {
		await this.client.lset(this.redisKey, index, '__DELETED__');
		await this.client.lrem(this.redisKey, 0, '__DELETED__');
		return true;
	}
}

module.exports = MessageStore;