import mongoose from 'mongoose';
import { env, isProduction } from './env.js';

export default async function connectDB() {
  if (env.mongoUri) {
    await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 10_000 });
    console.log('MongoDB connected');
    return;
  }

  // Never start production on an empty throwaway database.
  if (isProduction) throw new Error('MONGODB_URI is not set');

  const { MongoMemoryServer } = await import('mongodb-memory-server');
  const memory = await MongoMemoryServer.create();
  await mongoose.connect(memory.getUri());
  console.log('Using a temporary in-memory MongoDB. Data is lost when the server stops.');
}
