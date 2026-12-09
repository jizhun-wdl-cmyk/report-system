'use strict';
const db = require('./db');
const util = require('./util');

// 会话集合：{ token, userId, createdAt, expiresAt }
function createSession(userId) {
  const t = util.token(32);
  const rec = {
    id: t,
    token: t,
    userId,
    createdAt: util.nowISO(),
    expiresAt: Date.now() + 1000 * 60 * 60 * 24
  };
  db.coll('sessions').push(rec);
  db.persist(['sessions']);
  return t;
}

function getSessionUser(req) {
  let t = null;
  const auth = req.headers['authorization'] || '';
  if (auth.startsWith('Bearer ')) t = auth.slice(7);
  if (!t) t = req.headers['x-auth-token'] || '';
  if (!t && req.headers.cookie) {
    const cm = /(?:^|;\s*)rs_token=([^;]+)/.exec(req.headers.cookie);
    if (cm) t = decodeURIComponent(cm[1]);
  }
  if (!t) return null;
  const s = db.get('sessions', t);
  if (!s) return null;
  if (s.expiresAt && s.expiresAt < Date.now()) return null;
  const user = db.get('users', s.userId);
  if (!user) return null;
  return user;
}

function publicUser(user) {
  const role = user.isSuperAdmin ? null : db.get('roles', user.roleId || '');
  return {
    id: user.id,
    username: user.username,
    name: user.name,
    mobile: user.mobile,
    email: user.email,
    roleId: user.roleId,
    roleName: role ? role.name : (user.isSuperAdmin ? '平台超级管理员' : ''),
    isSuperAdmin: !!user.isSuperAdmin,
    companyId: user.companyId,
    status: user.status,
    permissions: user.isSuperAdmin ? ['*'] : (role ? (role.permissions || []) : [])
  };
}

// 权限码集合
const PERMISSIONS = {
  engineering: '工程',
  report: '报告',
  battery: '电池护照',
  sales: '销售',
  finance: '财务',
  setting: '系统设置'
};

function roleOf(user) {
  if (user.isSuperAdmin) return null;
  return db.get('roles', user.roleId || '');
}

function hasPerm(user, code) {
  if (user.isSuperAdmin) return true;
  const role = roleOf(user);
  if (!role) return false;
  const perms = role.permissions || [];
  if (perms.includes('*')) return true;
  return perms.includes(code);
}

function requireAuth(req, res, next) {
  const user = getSessionUser(req);
  if (!user) return util.fail(res, '登录已过期，请重新登录', 200, 40100);
  req.user = user;
  next();
}

function requireSuper(req, res, next) {
  const user = getSessionUser(req);
  if (!user) return util.fail(res, '登录已过期，请重新登录', 200, 40100);
  if (!user.isSuperAdmin) return util.fail(res, '无权访问', 200, 403);
  req.user = user;
  next();
}

module.exports = {
  createSession, getSessionUser, publicUser, roleOf, hasPerm,
  requireAuth, requireSuper, PERMISSIONS
};
