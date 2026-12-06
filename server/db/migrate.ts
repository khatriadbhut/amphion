// `npm run migrate`: apply pending migrations to the builder database and add the stand-in people.
import { openBuilderDb } from './index.js';
import { seedPeople } from '../auth/people.js';

const db = openBuilderDb(); // applies any pending migrations
seedPeople(db);
const names = db.prepare('SELECT name FROM schema_migrations ORDER BY name').pluck().all();
console.log(`Builder database ready. Migrations: ${names.join(', ')}`);
db.close();
