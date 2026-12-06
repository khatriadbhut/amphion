import { openBuilderDb } from './db/index.js';
import { seedPeople } from './auth/people.js';
import { config, builderOrigin, appsOrigin } from './config.js';
import { createAppsApp, createBuilderApp } from './app.js';

const db = openBuilderDb();
seedPeople(db);

createBuilderApp(db).listen(config.builder.port, config.builder.host, () => {
  console.log(`Amphion builder  → ${builderOrigin()}`);
});
createAppsApp(db).listen(config.apps.port, config.apps.host, () => {
  console.log(`Sealed apps host → ${appsOrigin()}`);
});
