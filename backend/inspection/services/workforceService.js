// KAYAD INSPECTION WORKFORCE - canonical inspector authorization and lifecycle helpers
import db from './dbAdapter.js';
import { AppError } from '../../utils/AppError.js';
import { getSupabase } from '../../utils/supabase.js';

const ACTIVE_ROLES = new Set(['ghost_checker', 'admin', 'superadmin']);

export async function getAssignedStaff(booking) {
  if (!booking?.assigned_staff_id) throw new AppError('No inspector assigned', 400);
  const staff = await db.findById('inspection_staff', booking.assigned_staff_id);
  if (!staff) throw new AppError('Assigned inspector not found', 404);
  if (!staff.is_active) throw new AppError('Assigned inspector is inactive', 403);
  return staff;
}

/**
 * R16 single policy for "may this person act as an inspector?" (membership in the business is ALWAYS required in addition):
 *   1. a professional inspector profile that is suspended / revoked / expired DENIES, even if the legacy role is still set
 *      (an explicit governance action must not be bypassed by an old role flag);
 *   2. otherwise an approved, unexpired professional inspector profile ALLOWS (organisation staff may be plain `user` accounts);
 *   3. otherwise the legacy `ghost_checker` role ALLOWS (compatibility; accounts approved before professional profiles existed).
 */
export async function inspectorStanding(userId, role) {
  const { data } = await getSupabase().from('professional_profiles').select('status,expires_at').eq('user_id', userId).eq('profession', 'inspector').maybeSingle();
  if (data) {
    if (['suspended', 'revoked', 'expired'].includes(data.status)) return false;
    if (data.status === 'approved' && !(data.expires_at && new Date(data.expires_at) < new Date())) return true;
  }
  return role === 'ghost_checker';
}

export async function assertInspectorAccess(booking, userId, role) {
  const staff = await getAssignedStaff(booking);
  if (role === 'admin' || role === 'superadmin') return staff;
  if (!(await inspectorStanding(userId, role))) throw new AppError('Inspector access required', 403);
  if (String(staff.user_id) !== String(userId)) throw new AppError('Not your inspection assignment', 403);
  return staff;
}

export async function assertStaffAssignable(providerId, staffId) {
  const staff = await db.findById('inspection_staff', staffId);
  if (!staff || String(staff.provider_id) !== String(providerId)) {
    throw new AppError('Invalid inspector', 400);
  }
  if (staff.affiliation_status !== 'confirmed') {
    throw new AppError('Inspector affiliation is not confirmed with this business', 409);
  }
  const provider = await db.findById('inspection_providers', providerId);
  if (!provider || provider.lifecycle_stage !== 'ACTIVE' || provider.status !== 'active' || provider.verification_status !== 'verified') {
    throw new AppError('This business is not currently eligible to take jobs', 409);
  }
  if (!staff.is_active || !staff.is_available) {
    throw new AppError('Inspector is inactive or unavailable', 409);
  }
  if (!staff.user_id) {
    throw new AppError('Inspector has no linked user account', 409);
  }
  const user = await db.findById('users', staff.user_id, 'id,role');
  const allowed = !!user && (['admin', 'superadmin'].includes(user.role) || (await inspectorStanding(user.id, user.role)));
  if (!allowed) {
    throw new AppError('Inspector account is not authorized', 403);
  }
  return staff;
}

export default { getAssignedStaff, assertInspectorAccess, assertStaffAssignable };
