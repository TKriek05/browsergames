// Worker thread for the balance tool: plays the matches it is sent.
import { parentPort } from 'node:worker_threads';
import { play } from './plan.js';

parentPort.on('message', ({ i, spec }) => parentPort.postMessage({ i, rec: play(spec) }));
