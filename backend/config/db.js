const mongoose = require('mongoose');

const getDbName = () => String(process.env.DB_NAME || 'eltor_coptic').trim();
const DEFAULT_DB_NAME = getDbName();

const getMongoUri = () => String(process.env.MONGODB_URI || '').trim();
let connectionPromise = null;

mongoose.connection.on('disconnected', () => {
    connectionPromise = null;
});

const normalizeMongoUri = (uri) => {
    const value = String(uri || '').trim();
    if (!value) {
        return '';
    }

    const parsed = new URL(value);
    if (!['mongodb:', 'mongodb+srv:'].includes(parsed.protocol)) {
        throw new Error('MONGODB_URI must use the mongodb:// or mongodb+srv:// scheme.');
    }
    const tlsOption = parsed.searchParams.get('tls') ?? parsed.searchParams.get('ssl') ?? '';
    const tlsDisabled = ['false', '0'].includes(tlsOption.toLowerCase());
    const enablesTls = parsed.protocol === 'mongodb+srv:'
        ? !tlsDisabled
        : ['true', '1'].includes(tlsOption.toLowerCase());
    if ((process.env.NODE_ENV === 'production' || process.env.VERCEL) && !enablesTls) {
        throw new Error('MONGODB_URI must enable TLS in production.');
    }
    parsed.pathname = `/${getDbName()}`;
    return parsed.toString();
};

const connectDB = async () => {
    if (mongoose.connection.readyState === 1) {
        return mongoose.connection;
    }

    const uri = normalizeMongoUri(getMongoUri());

    if (!uri) {
        throw new Error('MONGODB_URI is not configured.');
    }

    if (!connectionPromise) {
        const parsedPoolSize = Number.parseInt(String(process.env.MONGO_MAX_POOL_SIZE || ''), 10);
        const maxPoolSize = Number.isInteger(parsedPoolSize) && parsedPoolSize >= 1 && parsedPoolSize <= 100
            ? parsedPoolSize
            : (process.env.VERCEL ? 5 : 10);
        connectionPromise = mongoose.connect(uri, {
            dbName: getDbName(),
            maxPoolSize,
            minPoolSize: 0,
            maxIdleTimeMS: 30_000,
            serverSelectionTimeoutMS: 5_000,
            bufferCommands: false,
        }).finally(() => {
            connectionPromise = null;
        });
    }
    await connectionPromise;

    return mongoose.connection;
};

const testConnection = async () => {
    if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
        throw new Error('MongoDB is not connected.');
    }

    await mongoose.connection.db.admin().ping();
};

module.exports = { connectDB, testConnection, normalizeMongoUri, DEFAULT_DB_NAME, getDbName };
