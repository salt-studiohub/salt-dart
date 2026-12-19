const TITLES = new Set(['dr.', 'prof.', 'mr.', 'ms.', 'mrs.', 'engr.', 'atty.', 'fr.', 'sr.', 'rev.']);
/** "Ina Cruz" -> "Ina"; "Dr. Vega" -> "Dr. Vega" (a title alone is not a name). */
export const shortName = (name = '') => { const p = name.trim().split(/\s+/); return TITLES.has((p[0] || '').toLowerCase()) && p[1] ? `${p[0]} ${p[1]}` : p[0] || ''; };

