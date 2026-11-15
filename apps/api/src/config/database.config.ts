import { registerAs } from '@nestjs/config';

export default registerAs('database', () => {
  const host = (
    process.env.Database_IP ||
    process.env.DB_HOST ||
    process.env.DB_IP ||
    'localhost'
  ).trim();

  const port = parseInt(
    (process.env.Database_Port || process.env.DB_PORT || '5432').trim(),
    10,
  );

  const database = (
    process.env.Database_Database ||
    process.env.DB_DATABASE ||
    process.env.DB_NAME ||
    'tour'
  ).trim();

  const username = (
    process.env.Database_Username ||
    process.env.DB_USERNAME ||
    process.env.DB_USER ||
    'tour'
  ).trim();

  const password = (
    process.env.Database_Password ||
    process.env.DB_PASSWORD ||
    process.env.DB_PASS ||
    'tour'
  ).trim();

  const url = (process.env.DATABASE_URL || '').trim();

  return {
    host,
    port,
    database,
    username,
    password,
    url: url || undefined,
    synchronize: process.env.NODE_ENV !== 'production',
    logging: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : false,
    maxConnections: 20,
    connectionTimeoutMillis: 10000,
  };
});
