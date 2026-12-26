import React, { useEffect, useState } from 'react';

import { Product } from '../types/inventory';

interface DeleteProductsModalProps {
  products: Product[];
  onClose: () => void;
  /** Resolves to true when deleted. */
  onDelete: () => Promise<boolean>;
}

const MAX_NAMES = 6;

export const DeleteProductsModal: React.FC<DeleteProductsModalProps> = ({
  products,
  onClose,
  onDelete,
}) => {
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deleting) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, deleting]);

  const confirm = async () => {
    setDeleting(true);
    await onDelete();
    onClose();
  };

  const count = products.length === 1 ? 'product' : `${products.length} products`;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 no-print"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="delete-products-title"
      aria-describedby="delete-products-text"
      onClick={() => !deleting && onClose()}
    >
      <div
        className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="delete-products-title" className="text-lg font-semibold text-slate-900">
          Delete {products.length === 1 ? 'this product' : count}?
        </h2>
        <ul className="mt-3 space-y-1 text-sm font-medium text-slate-900">
          {products.slice(0, MAX_NAMES).map((product) => (
            <li key={product.id} className="truncate">
              {product.name}
            </li>
          ))}
          {products.length > MAX_NAMES && <li>and {products.length - MAX_NAMES} more</li>}
        </ul>
        <p id="delete-products-text" className="mt-3 text-sm text-slate-600">
          All pack sizes, stock and barcodes are removed, and customers can no longer buy{' '}
          {products.length === 1 ? 'it' : 'them'}. Past bills and orders are kept. This cannot be
          undone.
        </p>
        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            autoFocus
            disabled={deleting}
            onClick={onClose}
            className="rounded-md border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            Keep
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={() => void confirm()}
            className="rounded-md bg-red-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-60"
          >
            {deleting ? 'Deleting…' : `Delete ${count}`}
          </button>
        </div>
      </div>
    </div>
  );
};
