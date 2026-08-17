import React from 'react';

export interface StatusSettingsProps {
  onClose: () => void;
}

export const StatusSettings: React.FC<StatusSettingsProps> = ({ onClose }) => {
  return (
    <div className="fixed inset-0 z-50 bg-gray-950 text-white p-4">
      <div className="flex items-center justify-between border-b border-gray-800 pb-3 mb-4">
        <h2 className="text-xl font-bold">Status Settings</h2>
        <button onClick={onClose}>Done</button>
      </div>
      <p className="text-gray-400 text-sm">Configure default stories timers and visibility exclusions list.</p>
    </div>
  );
};
