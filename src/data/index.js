// The one place that decides where data lives. Everything else imports `data` from here.
import { createMemoryAdapter } from './adapters/memory.js';
import { createFirebaseAdapter } from './adapters/firebase.js';

// Firebase by default. Set VITE_DATA_ADAPTER=memory (e.g. in .env.local) to run the offline demo with no accounts.
const choice = import.meta.env?.VITE_DATA_ADAPTER || 'firebase';
export const data = choice === 'memory' ? createMemoryAdapter() : createFirebaseAdapter();
