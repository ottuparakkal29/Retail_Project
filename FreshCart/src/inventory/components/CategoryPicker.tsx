import React, { useState } from 'react';

interface CategoryPickerProps {
  categories: string[];
  value: string;
  onChange: (category: string) => void;
  /** The box for a new category is open. */
  adding: boolean;
  onAddingChange: (adding: boolean) => void;
  /** Saves a new category and selects it. Resolves to an error message, or null when saved. */
  onAdd: (name: string) => Promise<string | null>;
  /** The form was submitted while the box was still open. */
  unfinished: boolean;
}

const ADD_NEW = '__add_new__';
const FIELD_CLASS =
  'w-full min-w-0 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15';

export const CategoryPicker: React.FC<CategoryPickerProps> = ({
  categories,
  value,
  onChange,
  adding,
  onAddingChange,
  onAdd,
  unfinished,
}) => {
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');

  const close = () => {
    onAddingChange(false);
    setName('');
    setProblem('');
  };

  const add = async () => {
    if (saving) return;
    if (!name.trim()) return setProblem('Type the category name.');
    setSaving(true);
    const message = await onAdd(name);
    setSaving(false);
    if (message) setProblem(message);
    else close();
  };

  const message = problem || (unfinished ? 'Press Add or Cancel first.' : '');
  return (
    <div>
      <label
        htmlFor={adding ? 'new-category' : 'product-category'}
        className="block text-xs font-medium text-slate-700"
      >
        {adding ? 'New category' : 'Category'}
      </label>
      {adding ? (
        <>
          <input
            id="new-category"
            type="text"
            autoFocus
            maxLength={50}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setProblem('');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                // Enter would otherwise save the whole product.
                e.preventDefault();
                void add();
              }
              if (e.key === 'Escape' && !saving) close();
            }}
            placeholder="e.g. Snacks"
            className={`mt-1 ${FIELD_CLASS}`}
          />
          {message && (
            <p role="alert" className="mt-1 text-xs text-red-600">
              {message}
            </p>
          )}
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => void add()}
              className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {saving ? 'Adding…' : 'Add'}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={close}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
          </div>
        </>
      ) : (
        <select
          id="product-category"
          value={value}
          onChange={(e) =>
            e.target.value === ADD_NEW ? onAddingChange(true) : onChange(e.target.value)
          }
          className={`mt-1 ${FIELD_CLASS}`}
        >
          {categories.map((category) => (
            <option key={category} value={category}>
              {category}
            </option>
          ))}
          <option value={ADD_NEW}>+ Add new category</option>
        </select>
      )}
    </div>
  );
};
