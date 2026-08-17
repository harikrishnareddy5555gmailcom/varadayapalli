import React from 'react';

export interface StatusEditorProps {
  file: File;
  onPost: (file: File, caption: string) => void;
  onCancel: () => void;
}

export const StatusEditor: React.FC<StatusEditorProps> = ({ file, onPost, onCancel }) => {
  const [caption, setCaption] = React.useState('');
  const preview = React.useMemo(() => URL.createObjectURL(file), [file]);
  React.useEffect(() => {
    return () => URL.revokeObjectURL(preview);
  }, [preview]);

  return (
    <div className="fixed inset-0 z-50 bg-black text-white flex flex-col justify-between">
      <div className="flex items-center justify-between p-4 bg-black/40">
        <button onClick={onCancel}>Cancel</button>
        <button onClick={() => onPost(file, caption)} className="bg-emerald-600 px-4 py-2 rounded-full font-bold">
          Send Status
        </button>
      </div>
      <div className="flex-1 flex items-center justify-center p-4">
        {file.type.startsWith('video/') ? (
          <video src={preview} controls className="max-h-full max-w-full object-contain" />
        ) : (
          <img src={preview} alt="Edit" className="max-h-full max-w-full object-contain" />
        )}
      </div>
      <div className="p-4 bg-black/40">
        <input 
          type="text" 
          value={caption} 
          onChange={(e) => setCaption(e.target.value)}
          placeholder="Add caption..."
          className="w-full bg-white/20 border border-white/35 rounded-xl px-4 py-3 outline-none focus:bg-white/30"
        />
      </div>
    </div>
  );
};
