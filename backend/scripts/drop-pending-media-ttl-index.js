require('dotenv').config({ quiet: true });

const mongoose = require('mongoose');
const { connectDB } = require('../config/db');
const PhotoAsset = require('../models/PhotoAsset');

const run = async () => {
    await connectDB();
    const indexes = await PhotoAsset.collection.indexes();
    const ttlIndex = indexes.find((index) => index.key?.uploadExpiresAt === 1 && index.expireAfterSeconds === 0);
    if (ttlIndex) {
        await PhotoAsset.collection.dropIndex(ttlIndex.name);
        console.log(`Dropped expired-media TTL index: ${ttlIndex.name}`);
    } else {
        console.log('No pending-media TTL index found.');
    }
};

run()
    .catch((error) => {
        console.error('Could not migrate pending-media TTL index:', error.message);
        process.exitCode = 1;
    })
    .finally(async () => {
        await mongoose.disconnect();
    });
