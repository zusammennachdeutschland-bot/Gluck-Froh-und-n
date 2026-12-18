import React from 'react';
import { DrillInPageShell } from '../shared/components/DrillInPageShell';
import { SmartBackupCenter } from './SmartBackupCenter';
import { useApp } from '../context/AppContext';

interface BackupModalProps {
  onClose: () => void;
}

export const BackupModal: React.FC<BackupModalProps> = ({ onClose }) => {
  const { _t } = useApp();

  return (
    <DrillInPageShell
      pageId="backup-restore"
      title={_t('النسخ الاحتياطي والاستعادة', 'Backup & Restore', 'Sicherung & Wiederherstellung')}
      onBack={onClose}
      backLabel={_t('رجوع', 'Back', 'Zurück')}
      width="wide"
    >
      <div 
        onClick={(e) => e.stopPropagation()} 
        className="bg-surface w-full flex-1 min-h-0 overflow-hidden flex flex-col"
      >
        

        {/* Modal Scrollable Body */}
        <div className="p-3 sm:p-6 flex-1 min-h-0 overflow-y-auto">
          <SmartBackupCenter onBack={onClose} />
        </div>
      </div>
    </DrillInPageShell>
  );
};
