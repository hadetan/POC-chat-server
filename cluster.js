const { setupMaster } = require('@socket.io/sticky');
const cluster = require('cluster');
const http = require('http');
require('dotenv').config({ path: './.env' });
const numCPUs = require('os').cpus().length;

const WORKERS_COUNT = numCPUs / 2;
const PORT = process.env.PORT;

if (cluster.isMaster) {
	console.log(`Master ${process.pid} is running`);

	for (let i = 0; i < WORKERS_COUNT; i++) {
		cluster.fork();
	}

	cluster.on('exit', (worker) => {
		console.log(`Worker ${worker.process.pid} died`);
		cluster.fork();
	});

	const httpServer = http.createServer();

	setupMaster(httpServer, {
		loadBalancingMethod: 'least-connection',
	});

	httpServer.listen(PORT, () =>
		console.log(`Cluster listening at http://localhost:${PORT}`)
	);
} else {
	console.log(`Worker ${process.pid} started`);
	require('./index');
}
