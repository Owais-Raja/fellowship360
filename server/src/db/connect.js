import mongoose from 'mongoose';

export function extractDatabaseName(mongodbUri) {
  if (!mongodbUri || typeof mongodbUri !== 'string') {
    return '';
  }

  try {
    const parsed = new URL(mongodbUri);
    return parsed.pathname.replace(/^\/+/, '').split('/')[0] || '';
  } catch {
    return '';
  }
}

export function isPlaceholderUri(mongodbUri) {
  return !mongodbUri || mongodbUri.includes('<username>') || mongodbUri.includes('<cluster-host>');
}

export async function connectDatabase(mongodbUri) {
  if (isPlaceholderUri(mongodbUri)) {
    throw new Error('MONGODB_URI is missing or still uses template placeholders');
  }

  // Never log the full URI because it contains database credentials.
  await mongoose.connect(mongodbUri, {
    serverSelectionTimeoutMS: 5000
  });

  return mongoose.connection;
}

export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
