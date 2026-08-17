import React from 'react';

export interface StatusComposerProps {
  onCancel: () => void;
  onPost: (text: string, background: string) => void;
}

export const StatusComposer: React.FC<StatusComposerProps> = ({ onCancel, onPost }) => {
  const [text, setText] = React.useState('');
  const [bg, setBg] = React.useState('#128c7e');
  return (
    <div className="fixed inset-0 z-50 flex flex-col text-white" style={{ background: bg }}>
      <div className="flex items-center justify-between p-4">
        <button onClick={onCancel}>Cancel</button>
        <button onClick={() => onPost(text, bg)} className="bg-emerald-600 px-4 py-2 rounded-full font-bold">
          Post
        </button>
      </div>
      <div className="flex-1 flex items-center justify-center p-6">
        <textarea 
          value={text} 
          onChange={(e) => setText(e.target.value)}
          placeholder="Type a status..." 
          className="bg-transparent border-none outline-none text-center text-3xl placeholder:text-white/50 w-full resize-none font-bold"
        />
      </div>
      <div className="p-4 flex gap-2 justify-center">
        {['#128c7e', '#7c3aed', '#db2777', '#ea580c', '#2d3436'].map((color) => (
          <button 
            key={color} 
            onClick={() => setBg(color)} 
            className="w-8 h-8 rounded-full border border-white"
            style={{ backgroundColor: color }}
          />
        ))}
      </div>
    </div>
  );
};
