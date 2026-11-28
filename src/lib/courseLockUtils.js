/**
 * Course Locking, Deadline Scheduling & Individual Override Utilities
 */

export function parseCourseLockMetadata(course) {
  if (!course) {
    return {
      isLocked: false,
      lockReason: '',
      lockScheduledAt: null,
      userOverrides: {} // userId -> 'unlocked' | 'locked'
    };
  }

  const desc = course.description || '';
  const match = desc.match(/\[lockSettings:(.*?)\]/s);

  let isLocked = Boolean(course.is_locked);
  let lockReason = course.lock_reason || '';
  let lockScheduledAt = course.lock_scheduled_at ? new Date(course.lock_scheduled_at) : null;
  let userOverrides = {};

  if (match && match[1]) {
    try {
      const parsed = JSON.parse(match[1]);
      if (typeof parsed.isLocked === 'boolean') isLocked = parsed.isLocked;
      if (parsed.lockReason) lockReason = parsed.lockReason;
      if (parsed.lockScheduledAt) lockScheduledAt = new Date(parsed.lockScheduledAt);
      if (parsed.userOverrides && typeof parsed.userOverrides === 'object') {
        userOverrides = parsed.userOverrides;
      }
    } catch (e) {
      console.warn('Error parsing course lock metadata JSON tag:', e);
    }
  }

  return {
    isLocked,
    lockReason,
    lockScheduledAt,
    userOverrides
  };
}

export function encodeCourseLockMetadata(descriptionText, lockSettings) {
  let clean = (descriptionText || '').replace(/\[lockSettings:.*?\]/gs, '').trim();
  if (!lockSettings) return clean;

  const payload = {
    isLocked: Boolean(lockSettings.isLocked),
    lockReason: lockSettings.lockReason || '',
    lockScheduledAt: lockSettings.lockScheduledAt ? new Date(lockSettings.lockScheduledAt).toISOString() : null,
    userOverrides: lockSettings.userOverrides || {}
  };

  const tag = `[lockSettings:${JSON.stringify(payload)}]`;
  return clean ? `${clean}\n\n${tag}` : tag;
}

export function evaluateCourseLockStatus(course, userId, userRole, explicitUserOverridesMap = null) {
  if (!course) {
    return { isLocked: false, reason: '', scheduledDate: null, isDeadlinePassed: false, isUserUnlockedOverride: false };
  }

  // 1. Super Admin is NEVER locked out
  if (userRole === 'super_admin') {
    return { isLocked: false, reason: '', scheduledDate: null, isDeadlinePassed: false, isUserUnlockedOverride: false };
  }

  const metadata = parseCourseLockMetadata(course);
  const userOverrides = explicitUserOverridesMap || metadata.userOverrides || {};
  const userOverride = userId ? userOverrides[userId] : null;

  const scheduledDate = metadata.lockScheduledAt ? new Date(metadata.lockScheduledAt) : null;
  const isDeadlinePassed = scheduledDate ? (new Date() >= scheduledDate) : false;

  // 2. Individual User Overrides take highest precedence for standard users/admins
  if (userOverride === 'unlocked') {
    return {
      isLocked: false,
      reason: '',
      scheduledDate,
      isDeadlinePassed,
      isUserUnlockedOverride: true
    };
  }

  if (userOverride === 'locked') {
    return {
      isLocked: true,
      reason: metadata.lockReason || 'Course has been locked specifically for your user account by an administrator.',
      scheduledDate,
      isDeadlinePassed,
      isUserUnlockedOverride: false
    };
  }

  // 3. Master Course Lock
  if (metadata.isLocked) {
    return {
      isLocked: true,
      reason: metadata.lockReason || 'This course has been locked by the administrator.',
      scheduledDate,
      isDeadlinePassed,
      isUserUnlockedOverride: false
    };
  }

  // 4. Scheduled Deadline Expiration
  if (isDeadlinePassed) {
    return {
      isLocked: true,
      reason: metadata.lockReason || 'Course access deadline has expired and is now locked.',
      scheduledDate,
      isDeadlinePassed: true,
      isUserUnlockedOverride: false
    };
  }

  return {
    isLocked: false,
    reason: '',
    scheduledDate,
    isDeadlinePassed: false,
    isUserUnlockedOverride: false
  };
}
