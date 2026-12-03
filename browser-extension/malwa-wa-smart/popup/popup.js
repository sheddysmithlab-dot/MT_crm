(async function () {
  const LC = window.MalwaLC;
  const $ = (id) => document.getElementById(id);

  function show(text, err) {
    const el = $('msg');
    el.textContent = text || '';
    el.className = err ? 'err' : '';
  }

  async function refresh() {
    const s = await LC.getSettings();
    $('token').value = s.token || '';
    $('runToggle').checked = !!(s.enabled && !s.paused);
    const st = await LC.sendToWorker({ type: 'getStatus' });
    if (!st || !st.ok) {
      $('connText').textContent = 'Worker nahi mila — extension Reload';
      return;
    }
    $('connText').textContent = st.hasToken
      ? (st.tokenInvalid ? 'Connect code invalid' : (st.paused ? 'Paused' : 'Connected'))
      : 'Connect code missing';
    $('lastSync').textContent = st.lastSyncAt ? new Date(st.lastSyncAt).toLocaleTimeString() : '—';
    $('health').textContent = (st.health && st.health.detail) || st.lastError || 'WhatsApp Web kholo';
    const stats = st.stats || {};
    $('s-read').textContent = stats.read || 0;
    $('s-sent').textContent = stats.sent || 0;
    $('s-dup').textContent = stats.duplicates || 0;
  }

  $('saveBtn').addEventListener('click', async () => {
    const token = $('token').value.trim();
    if (!token) { show('CRM Settings se connect code paste karo', true); return; }
    await LC.saveSettings({ token, enabled: true, paused: false });
    await LC.sendToWorker({ type: 'tokenChanged' });
    const ping = await LC.sendToWorker({ type: 'testConnection' });
    if (ping && ping.ok) show('CRM se connect ho gaya');
    else show((ping && ping.error) || 'Connect fail', true);
    refresh();
  });

  $('runToggle').addEventListener('change', async (e) => {
    await LC.saveSettings({ paused: !e.target.checked, enabled: true });
    await LC.sendToWorker({ type: 'setPaused', paused: !e.target.checked });
    refresh();
  });

  $('waBtn').addEventListener('click', () => chrome.tabs.create({ url: 'https://web.whatsapp.com/' }));

  refresh();
})();
