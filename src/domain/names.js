const TITLES = new Set(['dr.', 'prof.', 'mr.', 'ms.', 'mrs.', 'engr.', 'atty.', 'fr.', 'sr.', 'rev.']);
/** "Ina Cruz" -> "Ina"; "Dr. Vega" -> "Dr. Vega" (a title alone is not a name). */
export const shortName = (name = '') => { const p = name.trim().split(/\s+/); return TITLES.has((p[0] || '').toLowerCase()) && p[1] ? `${p[0]} ${p[1]}` : p[0] || ''; };


/** What to call someone: their nickname if they set one, else their short name. */
export const callName = (user) => (user?.nickname || '').trim() || shortName(user?.name || '');
/** A nickname people may set: plain text, trimmed, short. */
export const cleanNickname = (v) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24);
