import { useEffect, useState } from 'react';

import { Place } from '@/lib/delivery';

import { Account } from './account';
import {
  loadAddresses,
  NewAddress,
  removeAddress,
  saveAddress,
  SavedAddress,
  updateAddress,
} from './addresses';

export interface AddressBook {
  /** null until they have loaded, and when nobody is signed in. */
  addresses: SavedAddress[] | null;
  /** Where the next order goes. */
  selected: SavedAddress | null;
  select: (id: string) => void;
  add: (address: NewAddress) => Promise<void>;
  update: (id: string, values: Partial<NewAddress>) => Promise<void>;
  setPin: (id: string, pin: Place) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

/** The signed-in customer's addresses, shared by the product popup and the cart. */
export function useAddressBook(account: Account | null): AddressBook {
  const [addresses, setAddresses] = useState<SavedAddress[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const accountId = account?.id;

  // Nothing of one customer may stay for the next.
  useEffect(() => {
    setAddresses(null);
    setSelectedId(null);
    if (!accountId) return;
    let cancelled = false;
    loadAddresses(accountId).then(
      (loaded) => {
        if (cancelled) return;
        setAddresses(loaded);
        setSelectedId(loaded[0]?.id ?? null);
      },
      () => {
        // A new address can still be entered.
        if (!cancelled) setAddresses([]);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [accountId]);

  const update = async (id: string, values: Partial<NewAddress>) => {
    const saved = await updateAddress(id, values);
    setAddresses((prev) => prev && prev.map((a) => (a.id === id ? saved : a)));
  };

  return {
    addresses,
    selected: addresses?.find((a) => a.id === selectedId) ?? null,
    select: setSelectedId,
    async add(address) {
      if (!accountId) return;
      const saved = await saveAddress(accountId, address);
      setAddresses((prev) => [saved, ...(prev ?? [])]);
      setSelectedId(saved.id);
    },
    update,
    setPin: (id, { lat, lng }) => update(id, { lat, lng }),
    async remove(id) {
      await removeAddress(id);
      const left = (addresses ?? []).filter((a) => a.id !== id);
      setAddresses(left);
      if (selectedId === id) setSelectedId(left[0]?.id ?? null);
    },
  };
}
