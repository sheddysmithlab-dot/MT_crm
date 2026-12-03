import React from 'react';
import useDeveloperMode from '@/hooks/useDeveloperMode';
import { getJobUid } from '@/utils/jobUid';

/**
 * Developer Mode only — shows short job_uid (+ optional step record id suffix).
 * Hidden for normal users.
 */
export default function DevJobUidChip({ jobUid, recordId, label = 'job' }) {
  const developerMode = useDeveloperMode();
  if (!developerMode) return null;

  const uid = String(jobUid || getJobUid({ job_uid: jobUid }) || '').trim();
  const rid = recordId != null ? String(recordId).trim() : '';
  if (!uid && !rid) return null;

  const shortRid = rid.length > 8 ? `${rid.slice(0, 8)}…` : rid;

  return (
    <span
      className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[10px] leading-none text-amber-800 dark:text-amber-200"
      title="Developer Mode — job flow identity"
    >
      {uid ? <span>job_uid:{uid}</span> : null}
      {uid && shortRid ? <span>·</span> : null}
      {shortRid ? (
        <span>
          {label}:{shortRid}
        </span>
      ) : null}
    </span>
  );
}
