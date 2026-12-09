'use strict';
const API = {
  base: '/api',
  token: localStorage.getItem('rs_token') || '',
  user: JSON.parse(localStorage.getItem('rs_user') || 'null'),

  setSession(token, user) {
    this.token = token;
    this.user = user;
    localStorage.setItem('rs_token', token);
    localStorage.setItem('rs_user', JSON.stringify(user));
    // 同步写入 cookie，供 <a href>/window.open 直接下载 DoC、导出文件等鉴权使用
    document.cookie = 'rs_token=' + encodeURIComponent(token) + '; path=/; max-age=2592000; SameSite=Lax';
  },
  clear() {
    this.token = '';
    this.user = null;
    localStorage.removeItem('rs_token');
    localStorage.removeItem('rs_user');
    document.cookie = 'rs_token=; path=/; max-age=0';
  },
  qs(params) {
    const sp = new URLSearchParams();
    for (const k in params) {
      if (params[k] !== undefined && params[k] !== null && params[k] !== '') sp.set(k, params[k]);
    }
    const s = sp.toString();
    return s ? '?' + s : '';
  },
  async request(method, path, body) {
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (this.token) headers['Authorization'] = 'Bearer ' + this.token;
    let res;
    try {
      res = await fetch(this.base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    } catch (e) {
      throw new Error('网络异常，请检查服务是否启动');
    }
    let json;
    try { json = await res.json(); } catch (e) { throw new Error('响应解析失败'); }
    if (json && json.code === 40100) {
      this.clear();
      location.hash = '#/login';
      throw new Error(json.message || '登录已过期');
    }
    if (!json || json.code !== 0) throw new Error((json && json.message) || '请求失败');
    return json.data;
  },
  get(p, params) { return this.request('GET', p + this.qs(params)); },
  post(p, b) { return this.request('POST', p, b); },
  put(p, b) { return this.request('PUT', p, b); },
  del(p) { return this.request('DELETE', p); }
};
