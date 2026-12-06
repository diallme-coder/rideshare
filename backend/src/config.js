'use strict';

require('dotenv').config();

function required(name, fallback) {
  const v = process.env[name] ?? fallback;
  if (v === undefined || v === '') {
    throw new Error(`Missing required environment variable ${name}`);
  }
  return v;
}

const env = process.env.NODE_ENV || 'development';
const isProd = env === 'production';

const config = {
  env,
  isProd,
  port: Number(process.env.PORT || 8080),
  publicBaseUrl: process.env.PUBLIC_BASE_URL || 'http://localhost:8080',
  corsOrigins: (process.env.CORS_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),

  db: {
    url: required('DATABASE_URL', isProd ? undefined : 'postgres://conakrygo:conakrygo@localhost:5432/conakrygo'),
    ssl: process.env.DATABASE_SSL === 'true',
    max: Number(process.env.DATABASE_POOL_MAX || 20),
    // Optional Postgres schema, to share one database with other apps (e.g. a free Render database)
    schema: (() => {
      const v = (process.env.DATABASE_SCHEMA || '').trim();
      if (v && !/^[a-z_][a-z0-9_]{0,62}$/.test(v)) throw new Error('DATABASE_SCHEMA must be a lowercase SQL identifier');
      return v;
    })(),
  },
  redisUrl: process.env.REDIS_URL || '',

  auth: {
    jwtSecret: required('JWT_SECRET', isProd ? undefined : 'dev-only-secret-do-not-use-in-production'),
    accessTtl: process.env.JWT_ACCESS_TTL || '15m',
    refreshTtlDays: Number(process.env.JWT_REFRESH_TTL_DAYS || 30),
    otpTtlSeconds: Number(process.env.OTP_TTL_SECONDS || 300),
    otpDevEcho: !isProd && process.env.OTP_DEV_ECHO !== 'false',
  },

  maps: {
    serverKey: process.env.GOOGLE_MAPS_SERVER_KEY || '',
    browserKey: process.env.GOOGLE_MAPS_BROWSER_KEY || '',
  },

  firebase: {
    serviceAccount: process.env.FIREBASE_SERVICE_ACCOUNT || '',
    storageBucket: process.env.FIREBASE_STORAGE_BUCKET || '',
  },

  orangeMoney: {
    baseUrl: process.env.OM_BASE_URL || 'https://api.orange.com',
    countryPath: process.env.OM_COUNTRY_PATH || 'dev',
    clientId: process.env.OM_CLIENT_ID || '',
    clientSecret: process.env.OM_CLIENT_SECRET || '',
    merchantKey: process.env.OM_MERCHANT_KEY || '',
    currency: process.env.OM_CURRENCY || 'OUV',
  },

  momo: {
    baseUrl: process.env.MOMO_BASE_URL || 'https://sandbox.momodeveloper.mtn.com',
    targetEnv: process.env.MOMO_TARGET_ENV || 'sandbox',
    currency: process.env.MOMO_CURRENCY || 'EUR',
    callbackSecret: process.env.MOMO_CALLBACK_SECRET || '',
    collection: {
      subscriptionKey: process.env.MOMO_COLLECTION_SUBSCRIPTION_KEY || '',
      apiUser: process.env.MOMO_COLLECTION_API_USER || '',
      apiKey: process.env.MOMO_COLLECTION_API_KEY || '',
    },
    disbursement: {
      subscriptionKey: process.env.MOMO_DISBURSEMENT_SUBSCRIPTION_KEY || '',
      apiUser: process.env.MOMO_DISBURSEMENT_API_USER || '',
      apiKey: process.env.MOMO_DISBURSEMENT_API_KEY || '',
    },
  },

  sms: {
    provider: process.env.SMS_PROVIDER || 'console',
    senderId: process.env.SMS_SENDER_ID || 'ConakryGo',
    webhookSecret: process.env.SMS_WEBHOOK_SECRET || '',
    orange: {
      clientId: process.env.ORANGE_SMS_CLIENT_ID || '',
      clientSecret: process.env.ORANGE_SMS_CLIENT_SECRET || '',
      senderAddress: process.env.ORANGE_SMS_SENDER_ADDRESS || '',
    },
    africastalking: {
      username: process.env.AT_USERNAME || '',
      apiKey: process.env.AT_API_KEY || '',
    },
    twilio: {
      accountSid: process.env.TWILIO_ACCOUNT_SID || '',
      authToken: process.env.TWILIO_AUTH_TOKEN || '',
      from: process.env.TWILIO_FROM || '',
    },
  },
};

module.exports = config;
