// A value that coaches edit where it is: click it, type, Enter (or click away) saves, Esc cancels.
// Without onSave it's plain text, so players, viewers and public pages only ever see the value.
import { useState } from 'react';

export default function EditCell({ value, onSave, type = 'text', label, children, className = '' }) {
  const [on, setOn] = useState(false);
  const v = value === null || value === undefined ? '' : String(value);
  if (!onSave) return <>{children ?? v}</>;
  if (!on) return <span className={`ec ${className}`} role="button" tabIndex={0} title="Click to edit" aria-label={label ? `Edit ${label}` : 'Edit'}
    onClick={(e) => { e.stopPropagation(); setOn(true); }} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOn(true); } }}>{children ?? (v || '–')}</span>;
  const done = (x) => { setOn(false); if (x !== null && x.trim() !== v.trim()) onSave(x.trim()); };
  return <input className={`input ec-in ${type === 'time' ? '' : 'ec-auto'}`} type={type} autoFocus onFocus={(e) => e.target.select()} defaultValue={v} aria-label={label || 'Edit'} size={Math.max(2, v.length + 1)}
    onClick={(e) => e.stopPropagation()} onBlur={(e) => done(e.target.value)}
    onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); else if (e.key === 'Escape') { e.target.value = v; setOn(false); } }} />;
}
