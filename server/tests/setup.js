const { MongoMemoryServer } = require("mongodb-memory-server");
const mongoose = require("mongoose");

let mongoServer;

beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create({
        instance: { ip: "127.0.0.1", args: ["--nounixsocket"] }
    });
    // Jest 29 runs CommonJS tests in a VM without native dynamic import.
    // Supply the same Node OS module the MongoDB driver imports at runtime.
    await mongoose.connect(mongoServer.getUri(), { runtimeAdapters: { os: require("node:os") } });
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
