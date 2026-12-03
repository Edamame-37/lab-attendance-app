function normalizeRoles(roles = []) {
  return Array.isArray(roles) ? roles : [];
}

function isAslab(roles) {
  return normalizeRoles(roles).includes('aslab');
}

function isAsisten(roles) {
  return normalizeRoles(roles).includes('asisten');
}

function canManageLab({ uid, roles, lab }) {
  if (isAslab(roles)) return true;
  if (!uid || !isAsisten(roles) || !lab) return false;
  return Array.isArray(lab.asprakIds) && lab.asprakIds.includes(uid);
}

function canManageSession({ uid, roles, session, lab }) {
  if (isAslab(roles)) return true;
  if (!uid || !isAsisten(roles) || !session) return false;
  return session.asistenId === uid || canManageLab({ uid, roles, lab });
}

module.exports = {
  canManageLab,
  canManageSession,
  isAsisten,
  isAslab,
};
