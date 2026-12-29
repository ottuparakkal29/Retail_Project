import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Factory,
  FileText,
  ImagePlus,
  Lock,
  Mail,
  MapPin,
  Phone,
  Send,
  Store,
  Trash2,
  TriangleAlert,
  Truck,
  Upload,
  Warehouse,
} from 'lucide-react';

import { errorMessage } from '@/inventory/api';
import { PLAIN } from '@/inventory/components/team/styles';
import { normalisePhone } from '@/inventory/utils/format';
import { ToastBanner } from '@/storefront/components/ToastBanner';

import { DISTRICTS, shopProblem } from './accountApi';
import {
  addDocument,
  Business,
  BusinessDocument,
  BusinessForm,
  DOCUMENT_CATEGORIES,
  DocumentCategory,
  formatDay,
  formatWhen,
  formOf,
  initialsOf,
  loadMyBusiness,
  removeDocument,
  saveMyBusiness,
  typeOf,
  useDocumentLinks,
} from './businessApi';
import { DocumentImage, PhotoDialog } from './PhotoDialog';
import { useTaluks } from './useTaluks';
import { useToast } from './useToast';

const REFRESH_MS = 30000;
const FILES = 'image/*,application/pdf';
const NO_DOCUMENTS: BusinessDocument[] = [];

const TYPES = [
  { type: 'Manufacturer', Icon: Factory },
  { type: 'Wholesaler', Icon: Warehouse },
  { type: 'Distributor', Icon: Truck },
  { type: 'Retailer', Icon: Store },
];

const BOX =
  'h-11 w-full rounded-xl border border-[#D6D3D1] bg-[#FAFAF9] px-3.5 text-sm text-[#1C1917] transition-colors placeholder:text-[#78716C] focus:border-[#15803D] focus:bg-white focus:outline-none focus:ring-3 focus:ring-[#15803D]/15 disabled:opacity-60';
const TITLE = 'mb-1.5 block text-xs font-semibold text-[#44403C]';

interface BusinessProfileProps {
  userId: string;
  /** Called when the admin approves the shop while this page is open. */
  onApproved?: () => void;
}

/** The shop's own profile: what the admin says about it, its details and its photos. */
export const BusinessProfile: React.FC<BusinessProfileProps> = ({ userId, onApproved }) => {
  // null until it has loaded.
  const [business, setBusiness] = useState<Business | null>(null);
  const [loadProblem, setLoadProblem] = useState('');
  /** Only what the owner changed, so that a refresh never takes away what they are typing. */
  const [edits, setEdits] = useState<Partial<BusinessForm>>({});
  const [newReply, setNewReply] = useState<string | null>(null);
  const [problem, setProblem] = useState('');
  /** What is being saved: 'save', 'submit', 'add' or the id of a photo. */
  const [busy, setBusy] = useState('');
  // State updates too late to stop a second click in the same moment; a ref does not.
  const busyRef = useRef(false);
  const [removingId, setRemovingId] = useState('');
  const [photoIndex, setPhotoIndex] = useState<number | null>(null);
  const { toast, show, dismiss } = useToast();
  const problemRef = useRef<HTMLParagraphElement>(null);

  const refresh = useCallback(
    () =>
      loadMyBusiness().then(
        (loaded) => {
          // What is being saved brings the newer state itself.
          if (busyRef.current) return;
          if (loaded) setBusiness(loaded);
          setLoadProblem(loaded ? '' : 'This account has no shop yet.');
        },
        (error) => setLoadProblem(errorMessage(error))
      ),
    []
  );
  useEffect(() => {
    void refresh();
    const check = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    const timer = window.setInterval(check, REFRESH_MS);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [refresh]);

  const isApproved = business?.status === 'approved';
  useEffect(() => {
    if (isApproved) onApproved?.();
  }, [isApproved, onApproved]);

  useEffect(() => {
    if (problem) problemRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [problem]);

  const links = useDocumentLinks(business?.documents ?? NO_DOCUMENTS);
  const saved = business && formOf(business);
  const form = saved && { ...saved, ...edits };
  const { taluks, problem: placeProblem, retry } = useTaluks(form?.district ?? '');

  if (!business || !saved || !form)
    return (
      <div className="py-24 text-center text-sm text-[#57534E]">
        {loadProblem ? (
          <div role="alert">
            <p className="mb-4">{loadProblem}</p>
            <button type="button" onClick={() => void refresh()} className={PLAIN}>
              Try again
            </button>
          </div>
        ) : (
          <p role="status">Loading your business profile…</p>
        )}
      </div>
    );

  const { status, documents } = business;
  const isWaiting = status === 'rejected';
  const reply = newReply ?? business.applicant_reply ?? '';
  const flagged = documents.filter((document) => document.flagged_issue).length;
  const isDirty =
    (Object.keys(form) as (keyof BusinessForm)[]).some(
      (key) => form[key].trim() !== saved[key].trim()
    ) || reply.trim() !== (business.applicant_reply ?? '');
  const missing = [
    !form.business_name.trim() && 'Business name',
    !form.contact_name.trim() && 'Owner name',
    !normalisePhone(form.contact_phone) && 'Valid phone number',
    !form.license_number.trim() && 'Licence number',
    !(form.district && form.taluk && form.village) && 'District, taluk and village',
    form.address.trim().length < 5 && 'Full shop or factory address',
    !isApproved && documents.length < 2 && 'At least 2 verification photos',
  ].filter(Boolean);

  const change = (values: Partial<BusinessForm>) => {
    setEdits((prev) => ({ ...prev, ...values }));
    setProblem('');
  };

  /** Resolves to false when it could not be saved. */
  const run = async (
    what: string,
    save: () => Promise<Business>,
    done: string,
    onProblem: (text: string) => void = (text) => show(text, 'info')
  ): Promise<boolean> => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(what);
    try {
      setBusiness(await save());
      show(done);
      return true;
    } catch (error) {
      onProblem(errorMessage(error));
      return false;
    } finally {
      busyRef.current = false;
      setBusy('');
    }
  };

  const save = async (submit: boolean) => {
    if (!submit && !isDirty) return show('Everything is saved already.', 'info');
    const phone = normalisePhone(form.contact_phone);
    let found = submit ? shopProblem(form) : '';
    if (form.business_name.trim().length < 2) found = 'Enter your registered business name.';
    else if (form.contact_name.trim().length < 2) found = 'Enter the owner’s name.';
    else if (!phone) found = 'Enter a valid 10-digit phone number.';
    if (found) return setProblem(found);
    setProblem('');
    const isSaved = await run(
      submit ? 'submit' : 'save',
      () => saveMyBusiness({ ...form, contact_phone: phone! }, reply, submit),
      submit ? 'Sent to FreshCart for approval.' : 'Your business profile is saved.',
      setProblem
    );
    if (!isSaved) return;
    setEdits({});
    setNewReply(null);
  };

  const replace = (document: BusinessDocument, file: File | undefined) => {
    if (file)
      void run(
        document.id,
        () => addDocument(userId, file, { replaces: document }),
        `${document.label} is replaced.`
      );
  };

  const input = (
    key: keyof BusinessForm,
    title: string,
    props: React.InputHTMLAttributes<HTMLInputElement> = {},
    Icon?: typeof Phone
  ) => (
    <label className="block">
      <span className={TITLE}>
        {title}
        {props.readOnly && (
          <Lock className="ml-1 inline h-3 w-3 text-[#78716C]" aria-hidden="true" />
        )}
      </span>
      <span className="relative block">
        {Icon && (
          <Icon
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A8A29E]"
            aria-hidden="true"
          />
        )}
        <input
          type="text"
          maxLength={100}
          autoComplete="off"
          disabled={!!busy}
          value={form[key]}
          onChange={(e) => change({ [key]: e.target.value })}
          {...props}
          className={`${BOX} ${Icon ? 'pl-10' : ''} ${
            props.readOnly ? '!border-[#E5E7EB] !bg-[#F5F5F4] !text-[#57534E]' : ''
          } ${props.className ?? ''}`}
        />
      </span>
    </label>
  );
  const select = (
    key: 'district' | 'taluk' | 'village',
    title: string,
    options: string[],
    waiting: string,
    after: Partial<BusinessForm> = {}
  ) => {
    // The saved place shows while the others are still loading.
    const all = form[key] && !options.includes(form[key]) ? [form[key], ...options] : options;
    return (
      <label className="block">
        <span className={TITLE}>{title}</span>
        <select
          // Otherwise a screen reader reads out every choice as part of the label.
          aria-label={title}
          disabled={!!busy || all.length === 0}
          value={form[key]}
          onChange={(e) => change({ ...after, [key]: e.target.value })}
          className={BOX}
        >
          <option value="" disabled>
            {all.length === 0 ? waiting : 'Choose'}
          </option>
          {all.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </label>
    );
  };

  const resubmit = (
    <button
      type="button"
      disabled={!!busy}
      onClick={() => void save(true)}
      className="inline-flex h-11 shrink-0 items-center justify-center gap-2 self-start whitespace-nowrap rounded-xl bg-[#15803D] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#166534] disabled:opacity-60 lg:self-center"
    >
      <Send className="h-4 w-4" aria-hidden="true" />
      {busy === 'submit' ? 'Sending…' : 'Resubmit for Approval'}
    </button>
  );

  const steps = [
    {
      title: '1. Submitted',
      detail: formatDay(business.submitted_at),
      mark: <Check className="h-3.5 w-3.5" aria-hidden="true" />,
      circle: 'bg-[#15803D] text-white',
      text: 'text-[#1C1917]',
    },
    {
      title: isWaiting ? '2. Fix Needed' : '2. Admin Review',
      detail: isWaiting
        ? flagged
          ? `${flagged} photo${flagged === 1 ? '' : 's'} flagged`
          : 'See the message above'
        : isApproved
          ? 'Completed'
          : 'In progress',
      mark: isApproved ? (
        <Check className="h-3.5 w-3.5" aria-hidden="true" />
      ) : isWaiting ? (
        '!'
      ) : (
        '2'
      ),
      circle: isApproved
        ? 'bg-[#15803D] text-white'
        : isWaiting
          ? 'bg-[#B45309] text-white'
          : 'bg-[#1C1917] text-white',
      text: 'text-[#1C1917]',
    },
    {
      title: '3. Approved',
      detail: isApproved ? 'Verified partner' : 'Opens your shop',
      mark: isApproved ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : '3',
      circle: isApproved
        ? 'bg-[#15803D] text-white'
        : 'border border-[#D6D3D1] bg-white text-[#78716C]',
      text: isApproved ? 'text-[#14532D]' : 'text-[#78716C]',
    },
  ];

  return (
    <div className="mx-auto w-full max-w-[1320px] text-[#1C1917]">
      <section>
        <p className="flex items-center gap-2 text-xs font-medium text-[#57534E]">
          <Building2 className="h-3.5 w-3.5 text-[#15803D]" aria-hidden="true" />
          <span className="font-semibold text-[#1C1917]">FreshCart</span>
          <span aria-hidden="true">·</span>
          Partner Profile &amp; Verification
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">My Business Profile</h1>
        <p className="mt-1 text-xs text-[#78716C] sm:text-sm">
          Check your approval status, update your details, and upload the photos or documents that
          FreshCart asks for.
        </p>
      </section>

      <section
        aria-label="Approval status"
        className={`mt-6 rounded-2xl border p-5 sm:p-6 ${
          isWaiting
            ? 'border-[#FDE68A] bg-[#FFFBEB]'
            : isApproved
              ? 'border-[#BBF7D0] bg-[#F0FDF4]'
              : 'border-[#E5E7EB] bg-white'
        }`}
      >
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            <span
              aria-hidden="true"
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border text-sm font-bold ${
                isWaiting
                  ? 'border-[#FCD34D] bg-white text-[#B45309]'
                  : isApproved
                    ? 'border-[#86EFAC] bg-white text-[#15803D]'
                    : 'border-[#E5E7EB] bg-[#FAFAF9] text-[#44403C]'
              }`}
            >
              {initialsOf(business.business_name)}
            </span>
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                {isWaiting ? (
                  <span className="inline-flex items-center gap-1.5 text-[#92400E]">
                    <TriangleAlert className="h-4 w-4 text-[#B45309]" aria-hidden="true" />
                    Action Needed: On the Waiting List
                  </span>
                ) : isApproved ? (
                  <span className="inline-flex items-center gap-1.5 text-[#14532D]">
                    <CheckCircle2 className="h-4 w-4 text-[#15803D]" aria-hidden="true" />
                    Verified &amp; Approved
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="h-4 w-4 text-[#57534E]" aria-hidden="true" />
                    Under Admin Review
                  </span>
                )}
                <span className="font-normal text-[#57534E]">{typeOf(business)}</span>
              </p>
              <h2 className="mt-1 break-words text-lg font-bold sm:text-xl">
                {business.business_name}
              </h2>
              {isWaiting ? (
                <p className="mt-1.5 max-w-2xl break-words text-xs leading-relaxed text-[#78350F] sm:text-sm">
                  <strong>Admin message:</strong>{' '}
                  {business.issue_note ?? 'Check your details and photos, and send them again.'}
                </p>
              ) : (
                <p
                  className={`mt-1 text-xs sm:text-sm ${isApproved ? 'text-[#166534]' : 'text-[#57534E]'}`}
                >
                  {isApproved
                    ? `${business.approved_at ? `Approved on ${formatDay(business.approved_at)}. ` : ''}Your shop is open on FreshCart.`
                    : `Submitted on ${formatWhen(business.submitted_at)}. FreshCart is checking your photos and details. Your shop opens here after approval.`}
                </p>
              )}
            </div>
          </div>
          {isWaiting && resubmit}
        </div>

        <ol className="mt-6 grid grid-cols-3 gap-3 border-t border-black/5 pt-4 text-xs">
          {steps.map(({ title, detail, mark, circle, text }) => (
            <li key={title} className="flex items-center gap-2 max-sm:flex-col max-sm:items-start">
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${circle}`}
              >
                {mark}
              </span>
              <div>
                <p className={`font-bold ${text}`}>{title}</p>
                <p className="hidden text-[11px] text-[#78716C] sm:block">{detail}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-6 grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        <form
          noValidate
          aria-label="Business details"
          onSubmit={(e) => {
            e.preventDefault();
            void save(false);
          }}
          className="rounded-2xl border border-[#E5E7EB] bg-white p-5 sm:p-6 lg:col-span-7"
        >
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#F5F5F4] pb-4">
            <div>
              <h2 className="text-base font-bold">Business Details</h2>
              <p className="text-xs text-[#78716C]">
                {isApproved
                  ? 'The details with a lock were checked. Ask the FreshCart admin to change them.'
                  : 'Fix any missing or wrong detail. The admin sees it as soon as you save.'}
              </p>
            </div>
            {missing.length === 0 ? (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#15803D]">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Profile complete
              </span>
            ) : (
              <span className="text-xs font-semibold text-[#B45309]">{missing.length} missing</span>
            )}
          </div>
          {missing.length > 0 && (
            <p className="mt-4 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-xs text-[#92400E]">
              <strong>Missing info:</strong> {missing.join(' · ')}
            </p>
          )}

          <div className="mt-5">
            <p className={TITLE}>Business Type</p>
            <div
              role="group"
              aria-label="Business type"
              className="grid grid-cols-2 gap-2 sm:grid-cols-4"
            >
              {TYPES.map(({ type, Icon }) => {
                const isChosen = form.business_type === type;
                return (
                  <button
                    key={type}
                    type="button"
                    aria-pressed={isChosen}
                    disabled={!!busy || (isApproved && !isChosen)}
                    onClick={() => !isApproved && change({ business_type: type })}
                    className={`flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border px-2 text-xs font-semibold transition-colors disabled:opacity-50 ${
                      isChosen
                        ? 'border-[#15803D] bg-[#F0FDF4] text-[#14532D]'
                        : 'border-[#E5E7EB] bg-white text-[#57534E] enabled:hover:bg-[#FAFAF9]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    {type}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {input('business_name', 'Business / Shop Name', {
              readOnly: isApproved,
              placeholder: 'e.g., Malabar Spice Mills',
            })}
            {input('contact_name', 'Owner Name', { placeholder: 'Full name' })}
            {input(
              'contact_phone',
              'Phone Number',
              { type: 'tel', maxLength: 20, className: 'font-mono tabular-nums' },
              Phone
            )}
            {input(
              'contact_email',
              'Email Address',
              { type: 'email', maxLength: 200, placeholder: 'business@example.com' },
              Mail
            )}
            {input('license_number', 'Licence Number', {
              readOnly: isApproved,
              maxLength: 50,
              className: 'font-mono',
            })}
            {input('gstin', 'GST Number (optional)', {
              readOnly: isApproved,
              maxLength: 15,
              placeholder: '32ABCDE1234F1Z5',
              className: 'font-mono',
              onChange: (e) => change({ gstin: e.target.value.toUpperCase() }),
            })}
            {input('fssai_number', 'FSSAI Number (optional)', {
              maxLength: 14,
              inputMode: 'numeric',
              placeholder: '14 digits',
              className: 'font-mono',
            })}
            {select('district', 'District', DISTRICTS, '', { taluk: '', village: '' })}
            {select(
              'taluk',
              'Taluk',
              [...(taluks?.keys() ?? [])],
              form.district ? 'Loading…' : 'Choose the district first',
              { village: '' }
            )}
            {select(
              'village',
              'Village',
              taluks?.get(form.taluk) ?? [],
              form.taluk ? 'Loading…' : 'Choose the taluk first'
            )}
            {placeProblem && (
              <p role="alert" className="text-xs text-[#DC2626] sm:col-span-2">
                {placeProblem}{' '}
                <button type="button" onClick={retry} className="font-semibold underline">
                  Try again
                </button>
              </p>
            )}
            <div className="sm:col-span-2">
              {input(
                'address',
                'Shop / Factory Address',
                { maxLength: 300, placeholder: 'Building, street, pincode' },
                MapPin
              )}
            </div>
          </div>

          <label className="mt-4 block border-t border-[#F5F5F4] pt-4">
            <span className={TITLE}>Message / Reply to Admin (optional)</span>
            <textarea
              rows={3}
              maxLength={500}
              disabled={!!busy}
              value={reply}
              onChange={(e) => {
                setNewReply(e.target.value);
                setProblem('');
              }}
              placeholder="Explain what you fixed, for example: added a bright, flat photo of the renewed licence."
              className="no-scrollbar w-full rounded-xl border border-[#D6D3D1] bg-[#FAFAF9] p-3 text-sm placeholder:text-[#78716C] focus:border-[#15803D] focus:bg-white focus:outline-none focus:ring-3 focus:ring-[#15803D]/15"
            />
          </label>

          {problem && (
            <p
              ref={problemRef}
              role="alert"
              className="mt-2 scroll-my-24 text-xs font-medium text-[#DC2626]"
            >
              {problem}
            </p>
          )}

          <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5">
            <button
              type="submit"
              disabled={!!busy}
              className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-xl border border-[#E5E7EB] bg-white px-5 text-xs font-semibold transition-colors hover:bg-[#F5F5F4] disabled:opacity-60"
            >
              <Check className="h-4 w-4 text-[#15803D]" aria-hidden="true" />
              {busy === 'save' ? 'Saving…' : isDirty ? 'Save Profile Changes' : 'Saved'}
            </button>
            {isWaiting && resubmit}
          </div>
        </form>

        <div className="space-y-5 lg:col-span-5">
          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 sm:p-6">
            <div className="border-b border-[#F5F5F4] pb-3.5">
              <h2 className="text-base font-bold">
                My Photos &amp; Documents ({documents.length})
              </h2>
              <p className="text-xs text-[#78716C]">
                {isApproved
                  ? 'These were checked and stay with your shop. You can add more.'
                  : 'Only you and the FreshCart admin can see them.'}
              </p>
            </div>
            {documents.length === 0 && (
              <p className="mt-4 text-xs text-[#78716C]">
                No photos yet. Add a photo of your licence below.
              </p>
            )}
            <ul aria-label="My photos" className="mt-4 space-y-3.5">
              {documents.map((document, index) => (
                <li
                  key={document.id}
                  className={`flex items-start gap-3 rounded-xl border p-3 ${
                    document.flagged_issue
                      ? 'border-[#F59E0B] bg-[#FFFBEB]/60'
                      : 'border-[#E5E7EB] bg-[#FAFAF9]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setPhotoIndex(index)}
                    aria-label={`View ${document.label}`}
                    className="group relative h-20 w-24 shrink-0 overflow-hidden rounded-lg bg-[#F5F5F4]"
                  >
                    <DocumentImage document={document} link={links.get(document.path)} canOpen />
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold">{document.label}</p>
                    <p className="mt-0.5 text-[11px] tabular-nums text-[#78716C]">
                      {document.category} · {formatDay(document.uploaded_at)}
                    </p>
                    {document.flagged_issue && (
                      <p className="mt-1.5 flex items-start gap-1 text-[11px] font-semibold text-[#B45309]">
                        <TriangleAlert className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                        <span className="min-w-0 break-words">
                          Needs re-upload: {document.flagged_issue}
                        </span>
                      </p>
                    )}
                    {!isApproved &&
                      (removingId === document.id ? (
                        <div className="mt-2.5 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={!!busy}
                            onClick={() =>
                              void run(
                                document.id,
                                () => removeDocument(document.id),
                                `${document.label} is removed.`
                              ).then(() => setRemovingId(''))
                            }
                            className="h-8 rounded-lg bg-red-700 px-3 text-[11px] font-semibold text-white hover:bg-red-800 disabled:opacity-60"
                          >
                            {busy === document.id ? 'Removing…' : 'Remove photo'}
                          </button>
                          <button
                            type="button"
                            disabled={!!busy}
                            onClick={() => setRemovingId('')}
                            className="h-8 rounded-lg border border-[#E5E7EB] bg-white px-3 text-[11px] font-semibold hover:bg-[#F5F5F4]"
                          >
                            Keep
                          </button>
                        </div>
                      ) : (
                        <div className="mt-2.5 flex flex-wrap items-center gap-2">
                          <label
                            className={`inline-flex h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-[11px] font-semibold transition-colors focus-within:ring-3 focus-within:ring-[#15803D]/30 ${
                              document.flagged_issue
                                ? 'bg-[#B45309] text-white hover:bg-[#92400E]'
                                : 'border border-[#E5E7EB] bg-white hover:bg-[#F5F5F4]'
                            } ${busy ? 'pointer-events-none opacity-60' : ''}`}
                          >
                            <Upload className="h-3 w-3" aria-hidden="true" />
                            {busy === document.id
                              ? 'Uploading…'
                              : document.flagged_issue
                                ? 'Re-upload Photo'
                                : 'Replace'}
                            <input
                              type="file"
                              accept={FILES}
                              disabled={!!busy}
                              aria-label={`Replace ${document.label}`}
                              onChange={(e) => {
                                replace(document, e.target.files?.[0]);
                                e.target.value = '';
                              }}
                              className="sr-only"
                            />
                          </label>
                          {documents.length > 1 && (
                            <button
                              type="button"
                              disabled={!!busy}
                              onClick={() => setRemovingId(document.id)}
                              aria-label={`Remove ${document.label}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white text-[#78716C] transition-colors hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      ))}
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <AddPhoto
            busy={!!busy}
            adding={busy === 'add'}
            onProblem={(text) => show(text, 'info')}
            onAdd={(file, label, category) =>
              run(
                'add',
                () => addDocument(userId, file, { label, category }),
                `${label} is added to your profile.`
              )
            }
          />
        </div>
      </section>

      {photoIndex !== null && documents[photoIndex] && (
        <PhotoDialog
          documents={documents}
          index={photoIndex}
          links={links}
          detail={`${documents[photoIndex].category} · ${formatDay(documents[photoIndex].uploaded_at)}`}
          onShow={setPhotoIndex}
          onClose={() => setPhotoIndex(null)}
        />
      )}
      <ToastBanner toast={toast} onDismiss={dismiss} />
    </div>
  );
};

const AddPhoto: React.FC<{
  busy: boolean;
  adding: boolean;
  onProblem: (text: string) => void;
  /** Resolves to false when it could not be saved. */
  onAdd: (file: File, label: string, category: DocumentCategory) => Promise<boolean>;
}> = ({ busy, adding, onProblem, onAdd }) => {
  const [label, setLabel] = useState('');
  const [category, setCategory] = useState<DocumentCategory>('Trade License');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  // The browser keeps the picture in memory until its address is given back.
  useEffect(() => () => URL.revokeObjectURL(preview), [preview]);

  const pick = (picked: File | undefined) => {
    if (!picked || busy) return;
    const isPhoto = picked.type.startsWith('image/');
    if (!isPhoto && picked.type !== 'application/pdf') return onProblem('Choose a photo or a PDF.');
    setFile(picked);
    setPreview(isPhoto ? URL.createObjectURL(picked) : '');
    if (!label.trim())
      setLabel(
        picked.name
          .replace(/\.[^/.]+$/, '')
          .replace(/[_-]+/g, ' ')
          .slice(0, 38)
      );
  };
  const clear = () => {
    setFile(null);
    setPreview('');
  };

  return (
    <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 sm:p-6">
      <h3 className="text-sm font-bold">Upload Additional Photo / Proof</h3>
      <p className="mt-0.5 text-xs text-[#78716C]">
        Add a signboard photo, a renewed GST sheet or a licence card.
      </p>
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block">
          <span className={TITLE}>Document Label</span>
          <input
            type="text"
            maxLength={60}
            disabled={busy}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="e.g., Renewed GST Photo"
            className={BOX}
          />
        </label>
        <label className="block">
          <span className={TITLE}>Category</span>
          <select
            aria-label="Category"
            disabled={busy}
            value={category}
            onChange={(e) => setCategory(e.target.value as DocumentCategory)}
            className={BOX}
          >
            {DOCUMENT_CATEGORIES.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          pick(e.dataTransfer.files[0]);
        }}
        className={`mt-3 rounded-xl border border-dashed p-4 text-center transition-colors focus-within:border-[#15803D] ${
          isDragging ? 'border-[#15803D] bg-[#F0FDF4]' : 'border-[#D6D3D1] bg-[#FAFAF9]'
        }`}
      >
        {file ? (
          <div className="flex flex-col items-center gap-3">
            {preview ? (
              <img
                src={preview}
                alt="The photo you chose"
                className="max-h-36 rounded-lg border border-[#E5E7EB] object-contain"
              />
            ) : (
              <span className="inline-flex max-w-full items-center gap-2 text-xs font-semibold">
                <FileText className="h-5 w-5 shrink-0 text-[#15803D]" aria-hidden="true" />
                <span className="truncate">{file.name}</span>
              </span>
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={clear}
                className="h-9 rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-semibold text-[#57534E] hover:bg-[#F5F5F4]"
              >
                Clear
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void onAdd(file, label.trim() || category, category).then((isSaved) => {
                    if (!isSaved) return;
                    clear();
                    setLabel('');
                  })
                }
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#15803D] px-4 text-xs font-semibold text-white hover:bg-[#166534] disabled:opacity-60"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                {adding ? 'Uploading…' : 'Add to Profile'}
              </button>
            </div>
          </div>
        ) : (
          <label className="flex cursor-pointer flex-col items-center gap-1.5 py-2">
            <ImagePlus className="h-6 w-6 text-[#15803D]" aria-hidden="true" />
            <span className="text-xs font-semibold">Click to choose a photo or drag it here</span>
            <span className="text-[11px] text-[#78716C]">
              JPG, PNG, WEBP or PDF from your phone or computer
            </span>
            <input
              type="file"
              accept={FILES}
              disabled={busy}
              aria-label="Choose a photo to add"
              onChange={(e) => {
                pick(e.target.files?.[0]);
                e.target.value = '';
              }}
              className="sr-only"
            />
          </label>
        )}
      </div>
    </div>
  );
};
