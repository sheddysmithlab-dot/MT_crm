(async function () {
  const LC = window.MalwaLC;
  const token = document.getElementById('token');
  const crm = document.getElementById('crm');
  const msg = document.getElementById('msg');
  const s = await LC.getSettings();
  token.value = s.token || '';
  crm.value = s.crmBaseUrl || LC.DEFAULT_CRM_URL;

  document.getElementById('save').addEventListener('click', async () => {
    await LC.saveSettings({
      token: token.value.trim(),
      crmBaseUrl: crm.value.trim() || LC.DEFAULT_CRM_URL,
      enabled: true,
      paused: false,
    });
    await LC.sendToWorker({ type: 'tokenChanged' });
    const ping = await LC.sendToWorker({ type: 'testConnection' });
    msg.textContent = ping && ping.ok ? 'Connected' : ((ping && ping.error) || 'Failed');
    msg.style.color = ping && ping.ok ? '#16a34a' : '#c8102e';
  });
})();
