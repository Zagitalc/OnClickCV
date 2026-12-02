const { MongoMemoryServer } = require("mongodb-memory-server");
const mongoose = require("mongoose");

let mongoServer;

beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create({
        instance: { ip: "127.0.0.1", args: ["--nounixsocket"] }
    });
    await mongoose.connect(mongoServer.getUri());
}, 120_000);

afterEach(async () => {
    if (mongoose.connection.readyState !== 1) {
        return;
    }
    for (const collection of Object.values(mongoose.connection.collections)) {
        await collection.deleteMany({});
    }
});

afterAll(async () => {
    try {
        await mongoose.disconnect();
    } finally {
        await mongoServer?.stop();
    }
});
