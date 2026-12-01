#!/usr/bin/env node
// Serves the test fixture site until stopped; prints its base URL on the first line (used by CI to test action.yml).
import { startFixture } from './fixture-server.mjs';

const fixture = await startFixture();
console.log(`${fixture.base}/`);
