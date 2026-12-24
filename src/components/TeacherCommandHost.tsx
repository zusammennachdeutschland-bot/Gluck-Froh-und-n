import React from 'react';
import { useTeacherCommands } from '../services/teacherCommandListener';
import { TeacherCommandConfirmModal } from './TeacherCommandConfirmModal';
import type { TeacherCommandContext } from '../shared/teacherCommands';

// Bundle D (2026-12-23): the MCP teacher-command inbox (listener +
// shared contract + confirmation modal, ~143 KB source) used to sit
// statically in the entry chunk although the card only appears when a
// pending command arrives. App lazy-loads this host right after first
// paint; the subscription then starts exactly as before (the hook
// reads ctx through a ref, so a fresh ctx object per render is fine).
export const TeacherCommandHost: React.FC<{ ctx: TeacherCommandContext }> = ({ ctx }) => {
  const { pending, approve, reject, queueCount } = useTeacherCommands(ctx);
  return (
    <TeacherCommandConfirmModal
      command={pending}
      onApprove={() => void approve()}
      onReject={() => void reject()}
      ctx={ctx}
      queueCount={queueCount}
    />
  );
};
