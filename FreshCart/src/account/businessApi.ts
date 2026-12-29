import { useEffect, useMemo, useState } from 'react';

import { prepareImage } from '@/inventory/utils/image';
import { supabase } from '@/lib/supabase';

import { BUSINESS_TYPES, EMPTY_SHOP, ShopDetails } from './accountApi';

const FOLDER = 'business-licenses';
const MAX_BYTES = 5 * 1024 * 1024;
/** Big enough to read the small print of a licence. */
const PHOTO_SIDE = 2200;
const LINK_SECONDS = 3600;

export const DOCUMENT_CATEGORIES = [
  'Store / Facility Photo',
  'Trade License',
  'Registration Proof',
] as const;
export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];

export interface BusinessDocument {
  id: string;
  label: string;
  category: DocumentCategory;
  path: string;
  /** What the admin wrote about this photo. */
  flagged_issue: string | null;
  uploaded_at: string;
}

type Nullable<T> = { [K in keyof T]: T[K] | null };

/** Everything about a shop's application. Only its owner and the admin can load it. */
export interface Business extends Nullable<ShopDetails> {
  id: string;
  business_name: string;
  /** Rejected means on the waiting list: the owner has to fix something. */
  status: 'pending' | 'approved' | 'rejected';
  contact_email: string | null;
  issue_note: string | null;
  applicant_reply: string | null;
  submitted_at: string;
  informed_at: string | null;
  approved_at: string | null;
  reupload_count: number;
  documents: BusinessDocument[];
}

/** What the owner can type on the profile page. */
export type BusinessForm = ShopDetails & { contact_email: string };

export const formOf = (business: Business): BusinessForm => {
  const form: BusinessForm = { ...EMPTY_SHOP, contact_email: '' };
  for (const key of Object.keys(form) as (keyof BusinessForm)[]) form[key] = business[key] ?? '';
  return { ...form, business_type: knownType(business) ?? '' };
};

function knownType({ business_type }: Business) {
  const type = business_type?.trim().toLowerCase();
  return BUSINESS_TYPES.find((known) => known.toLowerCase() === type);
}

export const typeOf = (business: Business) => knownType(business) ?? 'Retailer';

async function call<T>(name: string, values?: object): Promise<T> {
  const { data, error } = await supabase.rpc(name, values);
  if (error) throw error;
  return data as T;
}

/** null for an account without a shop. */
export const loadMyBusiness = () => call<Business | null>('get_my_business');

/** With `submit` it also goes to the admin again. */
export const saveMyBusiness = (form: BusinessForm, reply: string, submit: boolean) =>
  call<Business>('save_my_business', { p_details: form, p_reply: reply, p_submit: submit });

/** Uploads a photo or a PDF and puts it on the profile, or in the place of another one. */
export async function addDocument(
  userId: string,
  file: File,
  details: { label: string; category: DocumentCategory } | { replaces: BusinessDocument }
): Promise<Business> {
  const isPdf = file.type === 'application/pdf';
  if (!isPdf && !file.type.startsWith('image/')) throw new Error('Choose a photo or a PDF.');
  if (isPdf && file.size > MAX_BYTES) throw new Error('This PDF is too big. Use one under 5 MB.');
  const body = isPdf ? file : await prepareImage(file, PHOTO_SIDE);
  const path = `${userId}/${crypto.randomUUID()}.${isPdf ? 'pdf' : 'jpg'}`;
  const { error } = await supabase.storage
    .from(FOLDER)
    .upload(path, body, { contentType: isPdf ? file.type : 'image/jpeg' });
  if (error) throw error;
  const replaced = 'replaces' in details ? details.replaces : null;
  const { label, category } = replaced ?? (details as { label: string; category: string });
  return call('add_business_document', {
    p_path: path,
    p_label: label,
    p_category: category,
    p_replace: replaced?.id ?? null,
  });
}

export const removeDocument = (id: string) =>
  call<Business>('remove_business_document', { p_document_id: id });

export const loadBusinesses = () => call<Business[]>('admin_list_businesses');

/** Inform needs a message; the marked photos have to be uploaded again. */
export const decideBusiness = (
  id: string,
  decision: 'approve' | 'inform' | 'reopen',
  message = '',
  documentIds: string[] = []
) =>
  call<Business>('admin_decide_business', {
    p_business_id: id,
    p_decision: decision,
    p_message: message || null,
    p_document_ids: documentIds,
  });

export const isPdf = ({ path }: BusinessDocument) => path.toLowerCase().endsWith('.pdf');

/** Links to private photos, by their path. They work for an hour. */
export function useDocumentLinks(documents: BusinessDocument[]): Map<string, string> {
  const [links, setLinks] = useState<Map<string, string>>(() => new Map());
  const wanted = useMemo(() => documents.map(({ path }) => path).join('\n'), [documents]);
  useEffect(() => {
    if (!wanted) return;
    let cancelled = false;
    supabase.storage
      .from(FOLDER)
      .createSignedUrls(wanted.split('\n'), LINK_SECONDS)
      .then(({ data }) => {
        if (cancelled || !data) return;
        setLinks((prev) => {
          const next = new Map(prev);
          for (const { path, signedUrl } of data) if (path && signedUrl) next.set(path, signedUrl);
          return next;
        });
      });
    return () => {
      cancelled = true;
    };
  }, [wanted]);
  return links;
}

/** For example "29 Dec 2026 · 10:20 am". */
export function formatWhen(time: string | null): string {
  if (!time) return '';
  const date = new Date(time);
  return `${formatDay(time)} · ${date.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`;
}

export const formatDay = (time: string) =>
  new Date(time).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

export function initialsOf(name: string): string {
  const [first = '', second = ''] = name.trim().split(/\s+/);
  return (second ? `${[...first][0]}${[...second][0]}` : first.slice(0, 2)).toUpperCase() || 'BZ';
}

export const locationOf = ({ address, village, taluk, district }: Business) =>
  [address, village, taluk, district].filter(Boolean).join(', ');
