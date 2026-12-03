import { useCallback, useEffect, useState } from 'react';
import {
  Cable, RefreshCw, Pause, Play, ShieldOff, Copy, Check,
} from 'lucide-react';
import { toast } from 'sonner';
import Button from '@/components/ui/Button';
import {
  fetchMcpAdminStatus,
  patchMcpAdminConfig,
  pauseMcpJwt,
  resumeMcpJwt,
  revokeMcpJwt,
} from '@/api/mcpAdmin';

const MCP_URL = 'https://crmws.malwatrolley.com/mcp';

const ToggleRow = ({ label, hint, checked, onChange, disabled }) => (
  <div className="flex items-start justify-between gap-4 py-3 border-b border-gray-100 dark:border-gray-700 last:border-0">
    <div className="min-w-0">
      <p className="text-sm font-semibold text-gray-900 dark:text-dark-text">{label}</p>
      {hint ? <p className="text-xs text-gray-500 mt-0.5">{hint}</p> : null}
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-offset-1 disabled:opacity-50 ${
        checked ? 'bg-emerald-500 focus:ring-emerald-400' : 'bg-gray-300 dark:bg-gray-600 focus:ring-gray-400'
      }`}
    >
      <span
        className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  </div>
);

const McpGeminiTab = () => {
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchMcpAdminStatus();
      setStatus(data);
    } catch (err) {
      const message = err?.message || 'MCP status load failed';
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const applyConfig = async (patch) => {
    setBusy('config');
    try {
      const res = await patchMcpAdminConfig(patch);
      setStatus((prev) => ({
        ...(prev || {}),
        ...(res?.config || {}),
        ok: true,
      }));
      toast.success('MCP settings saved');
    } catch (err) {
      toast.error(err?.message || 'Save failed');
      await load();
    } finally {
      setBusy('');
    }
  };

  const runJwtAction = async (kind) => {
    setBusy(kind);
    try {
      let res;
      if (kind === 'pause') res = await pauseMcpJwt();
      else if (kind === 'resume') res = await resumeMcpJwt();
      else res = await revokeMcpJwt();
      setStatus((prev) => ({
        ...(prev || {}),
        ...(res?.config || {}),
        ok: true,
      }));
      toast.success(
        kind === 'pause'
          ? 'MCP JWT paused'
          : kind === 'resume'
            ? 'MCP JWT resumed'
            : 'MCP JWT revoked'
      );
    } catch (err) {
      toast.error(err?.message || 'JWT action failed');
    } finally {
      setBusy('');
    }
  };

  const copyUrl = async () => {
    try {
      await navigator.clipboard.writeText(MCP_URL);
      setCopied(true);
      toast.success('MCP URL copied');
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error('Copy failed');
    }
  };

  if (loading && !status) {
    return (
      <div className="flex items-center justify-center py-16">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-brand-red" />
      </div>
    );
  }

  const mcpEnabled = !!status?.mcp_enabled;
  const geminiAllow = !!status?.gemini_allow;
  const allowWrites = !!status?.allow_writes;
  const jwtPaused = !!status?.jwt_paused;

  return (
    <div className="space-y-5 max-w-3xl">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-brand-dark dark:text-dark-text flex items-center gap-2">
            <Cable className="h-5 w-5 text-sky-600" />
            Gemini MCP Connection
          </h2>
          <p className="text-sm text-gray-500 mt-0.5">
            Allow / disable remote MCP for Gemini, pause or revoke service JWT.
          </p>
        </div>
        <Button type="button" variant="secondary" size="sm" onClick={load} disabled={!!busy}>
          <RefreshCw className={`h-4 w-4 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      {error ? (
        <p className="text-sm text-red-600 rounded-lg border border-red-200 bg-red-50 p-3 dark:bg-red-900/20 dark:border-red-800">
          {error}
        </p>
      ) : null}

      <div className="rounded-xl border border-gray-200 dark:border-gray-700 p-4 space-y-3">
        <p className="text-xs font-semibold uppercase text-gray-500">Gemini Connectors URL</p>
        <div className="flex flex-wrap items-center gap-2">
          <code className="flex-1 min-w-0 text-xs sm:text-sm font-mono break-all bg-gray-50 dark:bg-gray-900/60 px-3 py-2 rounded-lg border dark:border-gray-700">
            {status?.public_url || MCP_URL}
          </code>
          <Button type="button" variant="secondary" size="sm" onClick={copyUrl}>
            {copied ? <Check className="h-4 w-4 mr-1" /> : <Copy className="h-4 w-4 mr-1" />}
            {copied ? 'Copied' : 'Copy'}
          </Button>
        </div>
        <p className="text-[11px] text-gray-500">
          Gemini → Settings → Connected apps → add this MCP URL.
        </p>
      </div>

      <div className="rounded-xl border border-gray-200 dark:border-gray-700 p-4">
        <ToggleRow
          label="MCP master"
          hint="Off = /mcp returns 503 (Gemini cannot connect)."
          checked={mcpEnabled}
          disabled={busy === 'config'}
          onChange={(v) => applyConfig({ mcp_enabled: v })}
        />
        <ToggleRow
          label="Allow Gemini (unauthenticated Connectors)"
          hint="On = Gemini web can use MCP without Bearer token. Off = token required."
          checked={geminiAllow}
          disabled={busy === 'config' || !mcpEnabled}
          onChange={(v) => applyConfig({ gemini_allow: v })}
        />
        <ToggleRow
          label="Allow MCP writes"
          hint="Off = create / update / delete tools blocked (read-only)."
          checked={allowWrites}
          disabled={busy === 'config' || !mcpEnabled}
          onChange={(v) => applyConfig({ allow_writes: v })}
        />
      </div>

      <div className="rounded-xl border border-gray-200 dark:border-gray-700 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-sm font-semibold dark:text-dark-text">MCP service JWT</p>
            <p className="text-xs text-gray-500 mt-0.5">
              Never expires until you Pause / Revoke here · Gen: {status?.jwt_generation ?? '—'}
              {' · '}
              {jwtPaused ? (
                <span className="text-amber-600 font-semibold">Paused</span>
              ) : (
                <span className="text-emerald-600 font-semibold">Active</span>
              )}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {jwtPaused ? (
              <Button
                type="button"
                size="sm"
                disabled={!!busy}
                onClick={() => runJwtAction('resume')}
                className="bg-emerald-600 hover:bg-emerald-700"
              >
                <Play className="h-4 w-4 mr-1" />
                Resume JWT
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={!!busy}
                onClick={() => runJwtAction('pause')}
              >
                <Pause className="h-4 w-4 mr-1" />
                Pause JWT
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              disabled={!!busy}
              onClick={() => {
                if (
                  window.confirm(
                    'Revoke MCP service JWT?\n\nCached token clear + generation bump. Gemini tools remint on next call.'
                  )
                ) {
                  void runJwtAction('revoke');
                }
              }}
              className="bg-red-600 hover:bg-red-700"
            >
              <ShieldOff className="h-4 w-4 mr-1" />
              Revoke JWT
            </Button>
          </div>
        </div>
        {status?.updated_at ? (
          <p className="text-[11px] text-gray-400">
            Last change: {new Date(status.updated_at).toLocaleString()}
            {status.updated_by ? ` · ${status.updated_by}` : ''}
          </p>
        ) : null}
      </div>

      <div className="rounded-lg bg-sky-50 dark:bg-sky-900/20 border border-sky-200 dark:border-sky-800 p-3 text-xs text-sky-900 dark:text-sky-100 space-y-1">
        <p className="font-semibold">Quick tips</p>
        <ul className="list-disc pl-4 space-y-0.5">
          <li>Gemini block → turn off <b>Allow Gemini</b> or <b>MCP master</b>.</li>
          <li>Emergency write lock → turn off <b>Allow MCP writes</b>.</li>
          <li>Suspect stolen token → <b>Revoke JWT</b>, optionally <b>Pause</b> until ready.</li>
        </ul>
      </div>
    </div>
  );
};

export default McpGeminiTab;
