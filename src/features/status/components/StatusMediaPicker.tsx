import React from 'react';

export interface StatusMediaPickerProps {
  onPick: (file: File) => void;
  onCancel: () => void;
}

export const StatusMediaPicker: React.FC<StatusMediaPickerProps> = ({ onPick, onCancel }) => {
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const trigger = () => fileInputRef.current?.click();
  const change = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onPick(file);
  };
  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
      <div className="bg-gray-800 text-white rounded-2xl p-6 max-w-sm w-full text-center">
        <h3 className="text-lg font-bold mb-4">Choose Media</h3>
        <input type="file" ref={fileInputRef} onChange={change} className="hidden" accept="image/*,video/*,audio/*" />
        <button onClick={trigger} className="w-full py-3 bg-emerald-600 rounded-xl font-bold mb-3">
          Select Photo / Video / Audio
        </button>
        <button onClick={onCancel} className="w-full py-3 bg-gray-700 rounded-xl font-bold text-gray-300">
          Cancel
        </button>
      </div>
    </div>
  );
};
