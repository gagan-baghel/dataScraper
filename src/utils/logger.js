const { LOG_LEVEL } = require('../config');

const LEVELS = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

function shouldLog(level) {
  return LEVELS[level] >= LEVELS[LOG_LEVEL];
}

function formatContext(context = {}) {
  const entries = Object.entries(context).filter(([, value]) => value !== undefined && value !== null);
  if (entries.length === 0) {
    return '';
  }

  return ` ${entries.map(([key, value]) => `${key}=${JSON.stringify(value)}`).join(' ')}`;
}

function log(level, message, context) {
  if (!shouldLog(level)) {
    return;
  }

  const line = `[${new Date().toISOString()}] ${level.toUpperCase()} ${message}${formatContext(context)}`;
  if (level === 'error') {
    console.error(line);
    return;
  }

  console.log(line);
}

module.exports = {
  logger: {
    debug(message, context) {
      log('debug', message, context);
    },
    info(message, context) {
      log('info', message, context);
    },
    warn(message, context) {
      log('warn', message, context);
    },
    error(message, context) {
      log('error', message, context);
    },
  },
};
