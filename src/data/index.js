// The one place that decides where data lives. Everything else imports `data` from here.
import { createMemoryAdapter } from './adapters/memory.js';
import { createFirebaseAdapter } from './adapters/firebase.js';

const choice = import.meta.env?.VITE_DATA_ADAPTER || 'memory';
export const data = choice === 'firebase' ? createFirebaseAdapter() : createMemoryAdapter();
