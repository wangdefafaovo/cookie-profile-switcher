/* Cookie Profile Switcher popup */
var activeTab = null;
var currentDomain = null;
var profiles = {};
var domainProfile = null;
var liveCookies = [];
var busy = false;

function getDomain(url) {
  try {
    var parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.hostname.toLowerCase();
  } catch (error) {
    return null;
  }
}

function emptyDomainProfile() {
  return { currentProfile: '默认', profileData: { '默认': [] } };
}

function normalizeDomainProfile(value) {
  if (!value || typeof value !== 'object') return emptyDomainProfile();
  var data = value.profileData && typeof value.profileData === 'object' ? value.profileData : {};
  var names = Object.keys(data);
  if (!names.length) {
    data = { '默认': [] };
    names = ['默认'];
  }
  names.forEach(function(name) {
    if (!Array.isArray(data[name])) data[name] = [];
  });
  if (!value.currentProfile || !Object.prototype.hasOwnProperty.call(data, value.currentProfile)) {
    value.currentProfile = names[0];
  }
  value.profileData = data;
  return value;
}

function showStatus(message, isError) {
  var status = document.getElementById('status');
  status.textContent = message || '';
  status.classList.toggle('error', !!isError);
}

function setBusy(value) {
  busy = value;
  document.querySelectorAll('button, input').forEach(function(control) {
    control.disabled = value;
  });
}

function cookieUrl(cookie) {
  var hostname = (cookie.domain || currentDomain).replace(/^\./, '');
  return (cookie.secure ? 'https://' : 'http://') + hostname + (cookie.path || '/');
}

function cookieRemovalDetails(cookie) {
  var details = { url: cookieUrl(cookie), name: cookie.name };
  if (cookie.storeId) details.storeId = cookie.storeId;
  if (cookie.firstPartyDomain) details.firstPartyDomain = cookie.firstPartyDomain;
  return details;
}

function cookieSetDetails(cookie) {
  var details = {
    url: cookieUrl(cookie),
    name: cookie.name,
    value: cookie.value,
    path: cookie.path || '/',
    secure: !!cookie.secure,
    httpOnly: !!cookie.httpOnly
  };
  if (cookie.domain && cookie.domain.charAt(0) === '.') details.domain = cookie.domain;
  if (typeof cookie.expirationDate === 'number') details.expirationDate = cookie.expirationDate;
  if (cookie.sameSite && cookie.sameSite !== 'unspecified') details.sameSite = cookie.sameSite;
  if (cookie.firstPartyDomain) details.firstPartyDomain = cookie.firstPartyDomain;
  if (cookie.storeId) details.storeId = cookie.storeId;
  return details;
}

async function getSiteCookies() {
  return browser.cookies.getAll({ domain: currentDomain });
}

async function restoreCookies(cookies) {
  for (var i = 0; i < cookies.length; i++) {
    var restored = await browser.cookies.set(cookieSetDetails(cookies[i]));
    if (!restored) throw new Error('浏览器未能恢复 Cookie“' + cookies[i].name + '”');
  }
}

async function replaceSiteCookies(currentCookies, targetCookies) {
  try {
    for (var i = 0; i < currentCookies.length; i++) {
      await browser.cookies.remove(cookieRemovalDetails(currentCookies[i]));
    }
    await restoreCookies(targetCookies);
  } catch (error) {
    // Best-effort rollback so a failed switch does not leave the site half-logged-out.
    try {
      var partialCookies = await getSiteCookies();
      for (var j = 0; j < partialCookies.length; j++) {
        await browser.cookies.remove(cookieRemovalDetails(partialCookies[j]));
      }
      await restoreCookies(currentCookies);
    } catch (rollbackError) {
      error.message += '；恢复原 Cookie 也未完成：' + rollbackError.message;
    }
    throw error;
  }
}

async function saveProfiles() {
  await browser.storage.local.set({ profiles: profiles });
}

async function initialize() {
  var tabs = await browser.tabs.query({ active: true, lastFocusedWindow: true });
  activeTab = tabs && tabs[0];
  currentDomain = activeTab && getDomain(activeTab.url);
  if (!currentDomain) {
    document.getElementById('domain_label').textContent = '此页面不支持 Cookie 配置';
    document.querySelectorAll('button, input').forEach(function(control) { control.disabled = true; });
    showStatus('请切换到普通网站（http 或 https）后再使用。', true);
    return;
  }

  document.getElementById('domain_label').textContent = currentDomain;
  var stored = await browser.storage.local.get('profiles');
  profiles = stored && stored.profiles && typeof stored.profiles === 'object' ? stored.profiles : {};
  var site = profiles[currentDomain];

  domainProfile = normalizeDomainProfile(site);
  profiles[currentDomain] = domainProfile;
  liveCookies = await getSiteCookies();
  if (!site) {
    // First visit: capture the live cookies so the site starts with one usable profile.
    domainProfile.profileData[domainProfile.currentProfile] = liveCookies;
    await saveProfiles();
  }
  renderProfiles();
}

function profileAccountHint(name) {
  var cookies = domainProfile.profileData[name] || [];
  var accountCookie = null;
  for (var i = 0; i < cookies.length; i++) {
    if (/^(user_?name|username|nick_?name|display_?name)$/i.test(cookies[i].name || '')) {
      accountCookie = cookies[i];
      break;
    }
  }
  if (!accountCookie || !accountCookie.value) return '';
  try {
    return decodeURIComponent(accountCookie.value);
  } catch (error) {
    return accountCookie.value;
  }
}

function liveAccountHint() {
  var cookies = liveCookies || [];
  for (var i = 0; i < cookies.length; i++) {
    if (/^(user_?name|username|nick_?name|display_?name)$/i.test(cookies[i].name || '')) {
      if (!cookies[i].value) return '';
      try {
        return decodeURIComponent(cookies[i].value);
      } catch (error) {
        return cookies[i].value;
      }
    }
  }
  return '';
}

function cookieValue(cookies, name) {
  for (var i = 0; i < (cookies || []).length; i++) {
    if (cookies[i].name === name) return cookies[i].value;
  }
  return null;
}

// Identify the account behind a cookie set, when the site exposes a stable id cookie.
// Used to decide whether live cookies still belong to the active profile before
// writing them back (token refresh) or leaving the profile untouched (manual re-login).
function accountIdentity(cookies) {
  var candidates = ['user_id', 'userId', 'uid', 'account_id', 'accountId', 'member_id'];
  for (var i = 0; i < candidates.length; i++) {
    var value = cookieValue(cookies, candidates[i]);
    if (value) return value;
  }
  return null;
}

function cookieSignature(cookies) {
  return (cookies || []).map(function(cookie) {
    return [cookie.name, cookie.domain || '', cookie.path || '/', cookie.value || ''].join('\u0001');
  }).sort().join('\u0002');
}

// Group saved profiles that hold the same account (same id cookie, or an identical
// cookie set when the site exposes no id). Returns { id: [profileName, ...] }.
function duplicateGroups() {
  var groups = {};
  Object.keys(domainProfile.profileData).forEach(function(name) {
    var cookies = domainProfile.profileData[name] || [];
    var id = accountIdentity(cookies);
    var key = id !== null ? 'id:' + id : 'sig:' + cookieSignature(cookies);
    (groups[key] = groups[key] || []).push(name);
  });
  var dupes = {};
  Object.keys(groups).forEach(function(key) {
    if (groups[key].length > 1) dupes[key] = groups[key];
  });
  return dupes;
}

// The profile that should survive a duplicate cleanup: the one with the most cookies
// (most complete snapshot); on a tie prefer the live account, then the last selected.
function keeperOf(names) {
  var liveId = accountIdentity(liveCookies);
  var best = names[0];
  var bestLen = (domainProfile.profileData[best] || []).length;
  var liveMatch = null;
  var currentMatch = null;
  names.forEach(function(name) {
    var len = (domainProfile.profileData[name] || []).length;
    if (len > bestLen) { best = name; bestLen = len; }
    if (liveId !== null && liveMatch === null && accountIdentity(domainProfile.profileData[name]) === liveId) liveMatch = name;
    if (currentMatch === null && name === domainProfile.currentProfile) currentMatch = name;
  });
  if (liveMatch !== null && (domainProfile.profileData[liveMatch] || []).length === bestLen) return liveMatch;
  if (currentMatch !== null && (domainProfile.profileData[currentMatch] || []).length === bestLen) return currentMatch;
  return best;
}

function renderProfiles() {
  var list = document.getElementById('profileList');
  list.textContent = '';

  var liveId = accountIdentity(liveCookies);
  var liveName = liveAccountHint();

  // Which saved profile (if any) the browser is actually logged in as right now.
  var matchedProfile = null;
  if (liveId !== null) {
    Object.keys(domainProfile.profileData).forEach(function(name) {
      if (matchedProfile === null && accountIdentity(domainProfile.profileData[name]) === liveId) {
        matchedProfile = name;
      }
    });
  } else {
    // Site exposes no stable account id: fall back to the last selected profile.
    matchedProfile = domainProfile.currentProfile;
  }

  // Keep "last selected" aligned with the account actually open in the browser.
  if (matchedProfile !== null && matchedProfile !== domainProfile.currentProfile) {
    domainProfile.currentProfile = matchedProfile;
    saveProfiles().catch(function() {});
  }

  var headerProfile = matchedProfile !== null ? matchedProfile : '未保存的新会话';
  document.getElementById('profile_label').textContent = headerProfile;

  if (liveId !== null && matchedProfile === null) {
    showStatus('浏览器当前登录的是“' + (liveName || '未知账号') + '”，尚未保存为配置。点“保存当前”即可存下。', false);
  }

  var dupes = duplicateGroups();
  var duplicateNames = {};
  Object.keys(dupes).forEach(function(key) {
    var keeper = keeperOf(dupes[key]);
    dupes[key].forEach(function(name) {
      if (name !== keeper) duplicateNames[name] = keeper;
    });
  });

  Object.keys(domainProfile.profileData).forEach(function(name) {
    var row = document.createElement('div');
    row.className = 'profile' + (name === matchedProfile ? ' active' : '');

    var title = document.createElement('div');
    title.className = 'profile-name';
    title.appendChild(document.createTextNode(name));
    var count = document.createElement('span');
    count.className = 'cookie-count';
    var hint = profileAccountHint(name);
    count.textContent = (hint ? hint + ' · ' : '') + (domainProfile.profileData[name] || []).length + ' 条';
    title.appendChild(count);
    if (name === matchedProfile) {
      var badge = document.createElement('span');
      badge.className = 'badge';
      badge.textContent = '当前';
      title.appendChild(badge);
    }
    if (duplicateNames[name]) {
      var dupeBadge = document.createElement('span');
      dupeBadge.className = 'badge';
      dupeBadge.style.color = '#b42318';
      dupeBadge.textContent = '重复';
      title.appendChild(dupeBadge);
    }
    row.appendChild(title);

    var actions = document.createElement('div');
    actions.className = 'actions';
    if (name !== matchedProfile) actions.appendChild(makeButton('切换', 'switch', name, ''));
    actions.appendChild(makeButton('改名', 'rename', name, ''));
    if (Object.keys(domainProfile.profileData).length > 1) {
      actions.appendChild(makeButton('删除', 'delete', name, 'danger'));
    }
    row.appendChild(actions);
    list.appendChild(row);
  });

  var dupeNames = Object.keys(duplicateNames);
  if (dupeNames.length > 0) {
    showStatus('发现 ' + dupeNames.length + ' 份重复配置（同一账号保存了多次），可点下方按钮清理，只保留 Cookie 最全的一份。', false);
    var cleanup = document.createElement('button');
    cleanup.type = 'button';
    cleanup.className = 'secondary';
    cleanup.id = 'dedupeButton';
    cleanup.textContent = '清理重复配置（保留最全的一份）';
    cleanup.addEventListener('click', function() { removeDuplicates(duplicateNames); });
    list.appendChild(cleanup);
  }
}

async function removeDuplicates(duplicateNames) {
  if (busy) return;
  var count = Object.keys(duplicateNames).length;
  if (!window.confirm('将删除 ' + count + ' 份重复配置，每个账号只保留 Cookie 最全的一份。\n\n不会删除浏览器里的 Cookie，也不会影响当前登录。是否继续？')) return;
  setBusy(true);
  try {
    Object.keys(duplicateNames).forEach(function(name) {
      if (name !== domainProfile.currentProfile) delete domainProfile.profileData[name];
    });
    // If the active profile itself was a duplicate, move to its keeper before deleting.
    if (duplicateNames[domainProfile.currentProfile]) {
      domainProfile.currentProfile = duplicateNames[domainProfile.currentProfile];
    }
    await saveProfiles();
    renderProfiles();
    showStatus('已清理 ' + count + ' 份重复配置。');
  } catch (error) {
    showStatus('清理失败：' + error.message, true);
  } finally {
    setBusy(false);
  }
}

function makeButton(label, action, name, extraClass) {
  var button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.dataset.action = action;
  button.dataset.name = name;
  if (extraClass) button.className = extraClass;
  return button;
}

async function createProfile(event) {
  event.preventDefault();
  if (busy) return;
  var input = document.getElementById('profileName_input');
  var name = input.value.trim();
  if (!name) return showStatus('请先输入配置名称。', true);
  var exists = Object.prototype.hasOwnProperty.call(domainProfile.profileData, name);
  if (exists) {
    if (!window.confirm('配置“' + name + '”已存在，要用当前浏览器的 Cookie 覆盖它吗？')) return;
  }

  setBusy(true);
  var previousCookies = domainProfile.profileData[name];
  try {
    var currentCookies = await getSiteCookies();
    liveCookies = currentCookies;
    var liveId = accountIdentity(currentCookies);

    // Same account already saved under another name: update that profile instead of
    // stacking a duplicate entry.
    var sameAccount = null;
    if (liveId !== null) {
      Object.keys(domainProfile.profileData).forEach(function(existing) {
        if (sameAccount === null && existing !== name && accountIdentity(domainProfile.profileData[existing]) === liveId) {
          sameAccount = existing;
        }
      });
    }
    if (sameAccount !== null) {
      var message = '当前登录的账号已保存为配置“' + sameAccount + '”。\n\n确定：覆盖更新该配置\n取消：仍以“' + name + '”另存一份';
      if (window.confirm(message)) {
        domainProfile.profileData[sameAccount] = currentCookies;
        domainProfile.currentProfile = sameAccount;
        await saveProfiles();
        input.value = '';
        renderProfiles();
        showStatus('已更新配置“' + sameAccount + '”（' + currentCookies.length + ' 条 Cookie）。');
        return;
      }
    }

    domainProfile.profileData[name] = currentCookies;
    // Saving a snapshot of the live session means this profile is now the active one;
    // otherwise the next switch would overwrite it with whatever is live.
    domainProfile.currentProfile = name;
    await saveProfiles();
    input.value = '';
    renderProfiles();
    showStatus('已保存当前网站的 Cookie（' + currentCookies.length + ' 条）。');
  } catch (error) {
    if (previousCookies === undefined) delete domainProfile.profileData[name];
    else domainProfile.profileData[name] = previousCookies;
    showStatus('保存失败：' + error.message, true);
  } finally {
    setBusy(false);
  }
}

async function switchProfile(name) {
  if (busy) return;
  if (!Object.prototype.hasOwnProperty.call(domainProfile.profileData, name)) return;
  var liveId = accountIdentity(liveCookies);
  if (liveId !== null && liveId === accountIdentity(domainProfile.profileData[name])) return;
  setBusy(true);
  showStatus('正在切换 Cookie…');
  var currentCookies = null;
  var oldCurrent = domainProfile.currentProfile;
  var oldProfileData = JSON.parse(JSON.stringify(domainProfile.profileData));
  var replacementApplied = false;
  try {
    currentCookies = await getSiteCookies();
    var freshLiveId = accountIdentity(currentCookies);
    var targetCookies = domainProfile.profileData[name];
    var targetSnapshot = JSON.parse(JSON.stringify(targetCookies));

    // Keep the previously selected profile fresh only when we can prove the live
    // session is still the same account (normal token refresh). A logged-out session
    // or an unknown identity must NEVER overwrite a saved login.
    var activeId = accountIdentity(domainProfile.profileData[oldCurrent] || []);
    if (freshLiveId !== null && activeId !== null && freshLiveId === activeId) {
      domainProfile.profileData[oldCurrent] = currentCookies;
    }

    await replaceSiteCookies(currentCookies, targetSnapshot);
    replacementApplied = true;
    domainProfile.currentProfile = name;
    await saveProfiles();
    liveCookies = targetSnapshot;
    renderProfiles();
    showStatus('已切换到“' + name + '”。');
    if (activeTab && activeTab.id) await browser.tabs.reload(activeTab.id);
  } catch (error) {
    if (replacementApplied && currentCookies) {
      try { await replaceSiteCookies(await getSiteCookies(), currentCookies); }
      catch (rollbackError) { error.message += '；回滚 Cookie 失败：' + rollbackError.message; }
    }
    domainProfile.profileData = oldProfileData;
    domainProfile.currentProfile = oldCurrent;
    try { await saveProfiles(); } catch (ignored) {}
    renderProfiles();
    showStatus('切换未能完成：' + error.message + '。请检查网站权限后重试。', true);
  } finally {
    setBusy(false);
  }
}

async function clearLocalCookies() {
  if (busy) return;
  if (!window.confirm('清空当前网站的全部本地 Cookie？\n\n注意：这只会删掉浏览器里的 Cookie，不会通知网站服务器，所以已保存配置里的登录态不会失效。\n\n清空后页面会变为未登录，你可以直接登录另一个账号。')) return;
  setBusy(true);
  try {
    var cookies = await getSiteCookies();
    for (var i = 0; i < cookies.length; i++) {
      await browser.cookies.remove(cookieRemovalDetails(cookies[i]));
    }
    liveCookies = [];
    renderProfiles();
    showStatus('已清空本地 Cookie（未通知网站）。现在可以直接登录另一个账号。');
    if (activeTab && activeTab.id) await browser.tabs.reload(activeTab.id);
  } catch (error) {
    showStatus('清空失败：' + error.message, true);
  } finally {
    setBusy(false);
  }
}

async function renameProfile(oldName) {
  var newName = window.prompt('请输入新的配置名称：', oldName);
  if (newName === null) return;
  newName = newName.trim();
  if (!newName) return showStatus('配置名称不能为空。', true);
  if (newName !== oldName && Object.prototype.hasOwnProperty.call(domainProfile.profileData, newName)) {
    return showStatus('这个配置名称已经存在，请换一个名称。', true);
  }
  if (newName === oldName) return;

  var nextData = {};
  Object.keys(domainProfile.profileData).forEach(function(name) {
    nextData[name === oldName ? newName : name] = domainProfile.profileData[name];
  });
  var previousData = domainProfile.profileData;
  var previousCurrent = domainProfile.currentProfile;
  domainProfile.profileData = nextData;
  if (domainProfile.currentProfile === oldName) domainProfile.currentProfile = newName;
  try {
    await saveProfiles();
    renderProfiles();
    showStatus('配置已重命名。');
  } catch (error) {
    domainProfile.profileData = previousData;
    domainProfile.currentProfile = previousCurrent;
    showStatus('重命名失败：' + error.message, true);
  }
}

async function deleteProfile(name) {
  if (busy || Object.keys(domainProfile.profileData).length < 2) return;
  if (!window.confirm('确定删除配置“' + name + '”？此操作不会删除当前网站的 Cookie。')) return;
  setBusy(true);
  try {
    var wasCurrent = name === domainProfile.currentProfile;
    if (wasCurrent) {
      var replacement = Object.keys(domainProfile.profileData).filter(function(profileName) { return profileName !== name; })[0];
      var cookies = await getSiteCookies();
      await replaceSiteCookies(cookies, domainProfile.profileData[replacement]);
      liveCookies = domainProfile.profileData[replacement];
      delete domainProfile.profileData[name];
      domainProfile.currentProfile = replacement;
      await saveProfiles();
      renderProfiles();
      if (activeTab && activeTab.id) await browser.tabs.reload(activeTab.id);
    } else {
      delete domainProfile.profileData[name];
      await saveProfiles();
      renderProfiles();
    }
    showStatus('配置已删除。');
  } catch (error) {
    showStatus('删除配置时出错：' + error.message, true);
  } finally {
    setBusy(false);
  }
}

document.addEventListener('DOMContentLoaded', function() {
  document.getElementById('createForm').addEventListener('submit', createProfile);
  document.getElementById('clearCookiesButton').addEventListener('click', clearLocalCookies);
  document.getElementById('profileList').addEventListener('click', function(event) {
    var button = event.target.closest('button[data-action]');
    if (!button || busy) return;
    var name = button.dataset.name;
    if (button.dataset.action === 'switch') switchProfile(name);
    if (button.dataset.action === 'restore') switchProfile(name);
    if (button.dataset.action === 'rename') renameProfile(name);
    if (button.dataset.action === 'delete') deleteProfile(name);
  });
  initialize().catch(function(error) {
    showStatus('读取配置失败：' + error.message, true);
  });
});
