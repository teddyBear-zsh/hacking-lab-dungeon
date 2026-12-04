'use strict';

const { loadConfig } = require('./config');
const { createApp } = require('./app');

const config = loadConfig();

createApp(config).listen(config.port, config.host, (error) => {
  if (error) throw error;
  console.log(`Intentionally vulnerable sandbox. Mode: ${config.mode}. http://${config.host}:${config.port}`);
});
