// Shared helper for SECURITY DEFINER RPC families that raise "<PREFIX>_CODE: message" (SQLSTATE P0001).
// The browser never sees database text: only the stable code and the human message our own functions wrote.
import { getSupabase } from './supabase.js';
import { AppError } from './AppError.js';

export function makeDomainRpc({ prefix, statusByCode, defaultStatus = 409, unavailable }) {
  const re = new RegExp(`\\b(${prefix}_[A-Z_]+)\\s*:\\s*(.*)$`, 's');
  const parse = (error) => {
    const m = String(error?.message || '').match(re);
    return m ? { code: m[1], message: m[2].split('\n')[0].trim() } : null;
  };
  return async function rpc(name, args) {
    const { data, error } = await getSupabase().rpc(name, args);
    if (!error) {
      if (data && typeof data === 'object' && data.ok === false && typeof data.code === 'string') {
        throw new AppError(data.message || 'The request could not be completed', statusByCode[data.code] || defaultStatus, { code: data.code });
      }
      return data;
    }
    const p = parse(error);
    if (p) throw new AppError(p.message || 'The request could not be completed', statusByCode[p.code] || defaultStatus, { code: p.code });
    throw new AppError(unavailable, 500, { rpc: name, pgCode: error.code || 'UNKNOWN' });
  };
}
