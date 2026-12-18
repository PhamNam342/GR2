import appConfig from './app.config.js';
import databaseConfig from './database.config.js';
import redisConfig from './redis.config.js';
import mqttConfig from './mqtt.config.js';
import jwtConfig from './jwt.config.js';
import sheetsConfig from './sheets.config.js';
import rateLimitConfig from './rate-limit.config.js';
import googleConfig from './google.config.js';
import roundsConfig from './rounds.config.js';
import uploadsConfig from './uploads.config.js';
import mailConfig from './mail.config.js';

export {
  appConfig,
  databaseConfig,
  redisConfig,
  mqttConfig,
  jwtConfig,
  sheetsConfig,
  rateLimitConfig,
  googleConfig,
  roundsConfig,
  uploadsConfig,
  mailConfig,
};

export const configurationLoaders = [
  appConfig,
  databaseConfig,
  redisConfig,
  mqttConfig,
  jwtConfig,
  sheetsConfig,
  rateLimitConfig,
  googleConfig,
  roundsConfig,
  uploadsConfig,
  mailConfig,
];

export * from './env.validation.js';
