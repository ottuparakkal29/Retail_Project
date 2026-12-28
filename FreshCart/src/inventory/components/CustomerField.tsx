import React, { useEffect, useId, useState } from 'react';

import { KnownCustomer, searchCustomers } from '../customersApi';
import { formatRupees } from '../utils/format';

interface CustomerFieldProps {
  field: 'name' | 'phone';
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
  placeholder: string;
  shopId: string;
  value: string;
  disabled: boolean;
  labelClassName: string;
  inputClassName: string;
  onChange: (value: string) => void;
  onBlur: () => void;
  onPick: (customer: KnownCustomer) => void;
}

const SEARCH_DELAY_MS = 150;

/** The name or phone number on the bill. While typing it offers customers who came before. */
export const CustomerField: React.FC<CustomerFieldProps> = ({
  field,
  label,
  Icon,
  placeholder,
  shopId,
  value,
  disabled,
  labelClassName,
  inputClassName,
  onChange,
  onBlur,
  onPick,
}) => {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState<KnownCustomer[]>([]);
  // None at first, so that Enter never swaps a new name for an old one.
  const [active, setActive] = useState(-1);
  const typed = value.trim();

  useEffect(() => {
    if (!open || !typed) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void searchCustomers(shopId, field, typed).then((customers) => {
        if (cancelled) return;
        setFound(customers);
        setActive(-1);
      });
    }, SEARCH_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, typed, shopId, field]);

  const shown = open && typed ? found : [];
  const isOpen = shown.length > 0;

  const close = () => {
    setOpen(false);
    setFound([]);
    setActive(-1);
  };
  const pick = (customer: KnownCustomer) => {
    close();
    onPick(customer);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!isOpen) return setOpen(true);
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive(
        active < 0 && step < 0 ? shown.length - 1 : (active + step + shown.length) % shown.length
      );
    } else if (e.key === 'Escape') {
      close();
    } else if (e.key === 'Enter' && isOpen) {
      e.preventDefault();
      if (shown[active]) pick(shown[active]);
      else close();
    }
  };

  return (
    <div className="relative">
      <label className={labelClassName}>
        <Icon className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
        {label}
        <input
          type={field === 'name' ? 'text' : 'tel'}
          inputMode={field === 'name' ? 'text' : 'tel'}
          role="combobox"
          aria-expanded={isOpen}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={shown[active] ? `${listId}-${active}` : undefined}
          autoComplete="off"
          maxLength={field === 'name' ? 100 : undefined}
          disabled={disabled}
          value={value}
          placeholder={placeholder}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          onBlur={() => {
            close();
            onBlur();
          }}
          onKeyDown={handleKeyDown}
          className={inputClassName}
        />
      </label>
      {isOpen && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Earlier customers"
          // Keeps the cursor in the box, so the list does not close before the click counts.
          onMouseDown={(e) => e.preventDefault()}
          className="absolute left-0 top-full z-30 mt-1 w-full overflow-hidden rounded-md border border-slate-200 bg-white shadow-lg"
        >
          {shown.map((customer, index) => (
            <li
              key={customer.phone || customer.name}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === active}
              onMouseMove={() => index !== active && setActive(index)}
              onClick={() => pick(customer)}
              className={`flex cursor-pointer items-center justify-between gap-3 px-3 py-2 ${
                index === active ? 'bg-[#F0FDF4]' : ''
              }`}
            >
              <span className="min-w-0">
                <span className="block break-words text-[13px] font-medium text-slate-900">
                  {customer.name || 'No name'}
                </span>
                <span className="block text-[11px] leading-4 tabular-nums text-slate-500">
                  {customer.phone || 'No phone number'}
                </span>
              </span>
              {customer.owed > 0 && (
                <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-amber-900">
                  Owes {formatRupees(customer.owed)}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
