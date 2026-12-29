-- Carton barcodes, loose goods in kg, repacking them into packs, and what goes on a pack's sticker.
-- Needs 20261228130000_staff_salary.sql. Safe to run more than once.
begin;

-- True for a 13-digit (EAN-13) or 14-digit (ITF-14) code with the right check digit.
create or replace function public.is_gtin(p_code text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_code, '') ~ '^[0-9]{13,14}$' and (
    -- From the right, the digits count 1, 3, 1, 3...
    select sum(digit::integer * case when place % 2 = 1 then 1 else 3 end) % 10 = 0
    from regexp_split_to_table(reverse(p_code), '') with ordinality as digits (digit, place)
  );
$$;

alter table public.product_variants
  -- The barcode on the outside of a carton, and how many of this item are inside. This is not
  -- pack_quantity, which is for a box that is its own item with its own stock.
  add column if not exists carton_barcode text,
  add column if not exists carton_quantity integer,
  -- A factory's item in its own packing.
  add column if not exists is_branded boolean not null default false,
  -- Counted in kg: one unit of stock is 1 kg.
  add column if not exists is_loose boolean not null default false,
  -- The loose item this one is packed from.
  add column if not exists bulk_variant_id uuid references public.product_variants (id)
    on delete set null,
  add column if not exists is_repacked_item boolean not null default false,
  add column if not exists shelf_life_days integer;
-- Read from the code itself, so it is never wrong. Codes that start with 2 are only for use
-- inside a shop; the others are given out by GS1.
alter table public.product_variants
  add column if not exists barcode_source text generated always as (
    case
      when barcode_format = 'EAN13' and barcode_value ~ '^2' then 'APP_INTERNAL_200'
      when barcode_format = 'EAN13' then 'GS1_OFFICIAL'
    end
  ) stored;

alter table public.product_variants
  drop constraint if exists product_variants_carton_check,
  drop constraint if exists product_variants_loose_check,
  drop constraint if exists product_variants_shelf_life_check;
alter table public.product_variants
  add constraint product_variants_carton_check check (
    (carton_barcode is null and carton_quantity is null)
    or (public.is_gtin(carton_barcode) and carton_quantity between 2 and 10000
      and carton_quantity is not null)
  ),
  add constraint product_variants_loose_check check (
    not is_loose or (weight_value = 1 and weight_unit = 'kg' and pack_quantity = 1
      and carton_barcode is null and bulk_variant_id is null and not is_branded)
  ),
  add constraint product_variants_shelf_life_check check (shelf_life_days between 1 and 3650);
create unique index if not exists product_variants_business_carton_key
  on public.product_variants (business_id, carton_barcode);
create index if not exists product_variants_bulk_idx on public.product_variants (bulk_variant_id);

-- One code means one thing in a shop, and a wholesaler does not make up or change the codes of
-- a factory's items.
create or replace function public.check_variant_codes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- Made by this app: 200..., a carton code made from one, or FC-...
  v_made constant text := '^(2[0-9]{12}|[0-9]2[0-9]{12}|FC-.*)$';
begin
  if new.carton_barcode = new.barcode_value or exists (
    select 1 from public.product_variants as other
    where other.business_id = new.business_id
      and other.id <> new.id
      and (
        upper(btrim(other.barcode_value)) = new.carton_barcode
        or other.carton_barcode in (new.carton_barcode, btrim(new.barcode_value))
      )
  ) then
    raise exception 'That barcode is already used by another item or carton in your shop'
      using detail = 'BARCODE_TAKEN';
  end if;

  if not exists (
    select 1 from public.business_profiles
    where business_profiles.id = new.business_id
      and lower(btrim(business_profiles.business_type)) = 'wholesaler'
  ) then
    return new;
  end if;

  if tg_op = 'UPDATE' and old.is_branded and (
    not new.is_branded
    or new.barcode_value is distinct from old.barcode_value
    or (old.carton_barcode is not null
      and new.carton_barcode is distinct from old.carton_barcode)
  ) then
    raise exception 'This is a branded item. Only its factory can change its barcode.'
      using detail = 'BRANDED_LOCKED';
  end if;
  -- The factory may use such a code itself; then its item has the same one.
  if new.is_branded and (
    (upper(btrim(new.barcode_value)) ~ v_made and not exists (
      select 1 from public.product_variants as factory
      where factory.business_id <> new.business_id
        and upper(btrim(factory.barcode_value)) = upper(btrim(new.barcode_value))
    ))
    or (new.carton_barcode ~ v_made and not exists (
      select 1 from public.product_variants as factory
      where factory.business_id <> new.business_id
        and factory.carton_barcode = new.carton_barcode
    ))
  ) then
    raise exception 'Scan the barcode that is printed on a branded item. You cannot make one for it.'
      using detail = 'BRANDED_NEEDS_FACTORY_CODE';
  end if;
  return new;
end;
$$;
drop trigger if exists product_variants_check_codes on public.product_variants;
create trigger product_variants_check_codes
  before insert or update of barcode_value, carton_barcode, is_branded on public.product_variants
  for each row execute function public.check_variant_codes();

-- As before, and with the carton, loose and repacking details.
create or replace function public.create_product_with_gst(p_product jsonb, p_variants jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product_id uuid := public.create_product_with_variants(p_product, p_variants);
begin
  update public.product_variants
  set
    pack_quantity = coalesce((item ->> 'pack_quantity')::integer, product_variants.pack_quantity),
    cost_rupees = round((item ->> 'cost_rupees')::numeric, 2),
    carton_barcode = nullif(btrim(item ->> 'carton_barcode'), ''),
    carton_quantity = (item ->> 'carton_quantity')::integer,
    is_branded = coalesce((item ->> 'is_branded')::boolean, false),
    is_loose = coalesce((item ->> 'is_loose')::boolean, false),
    shelf_life_days = (item ->> 'shelf_life_days')::integer
  from jsonb_array_elements(p_variants) as item
  where product_variants.product_id = v_product_id
    and product_variants.barcode_value = btrim(item ->> 'barcode_value');

  perform public.link_packs(
    (item ->> 'bulk_variant_id')::uuid, array[product_variants.id], true
  )
  from jsonb_array_elements(p_variants) as item
  join public.product_variants
    on product_variants.product_id = v_product_id
    and product_variants.barcode_value = btrim(item ->> 'barcode_value')
  where item ->> 'bulk_variant_id' is not null;

  perform public.set_product_gst(
    v_product_id, p_product ->> 'hsn_code', (p_product ->> 'is_tax_inclusive')::boolean
  );
  return v_product_id;
end;
$$;

-- Changes an item's own barcode, its carton and how long it stays good.
create or replace function public.set_variant_codes(
  p_variant_id uuid,
  p_barcode text,
  p_carton_barcode text,
  p_carton_quantity integer,
  p_shelf_life_days integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_barcode text := btrim(coalesce(p_barcode, ''));
  v_carton text := nullif(btrim(p_carton_barcode), '');
  v_variant public.product_variants;
begin
  if v_barcode !~ '^[ -~]{3,36}$' then
    raise exception 'A barcode has 3 to 36 letters and numbers' using detail = 'INVALID_BARCODE';
  end if;
  if v_carton is not null and not public.is_gtin(v_carton) then
    raise exception 'A carton barcode has 13 or 14 digits. This one is not right.'
      using detail = 'INVALID_BARCODE';
  end if;
  if (v_carton is null) <> (p_carton_quantity is null)
    or p_carton_quantity not between 2 and 10000 then
    raise exception 'Enter the carton''s barcode and how many are inside, 2 to 10000'
      using detail = 'INVALID_QUANTITY';
  end if;
  if p_shelf_life_days not between 1 and 3650 then
    raise exception 'The days it stays good must be 1 to 3650' using detail = 'INVALID_QUANTITY';
  end if;

  update public.product_variants
  set
    barcode_value = v_barcode,
    barcode_format = case
      when v_barcode = product_variants.barcode_value then product_variants.barcode_format
      when length(v_barcode) = 13 and public.is_gtin(v_barcode) then 'EAN13'
      else 'CODE128'
    end,
    carton_barcode = v_carton,
    carton_quantity = p_carton_quantity,
    shelf_life_days = p_shelf_life_days,
    updated_at = now()
  where product_variants.id = p_variant_id
    and product_variants.business_id = public.inventory_business_id()
  returning * into v_variant;
  if not found then
    raise exception 'This item was not found in your shop' using detail = 'NOT_FOUND';
  end if;
  return to_jsonb(v_variant);
end;
$$;

-- What one pack weighs in kg, or null when it is not sold by weight.
create or replace function public.weight_in_kg(p_value numeric, p_unit text)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select p_value * case p_unit
    when 'kg' then 1 when 'g' then 0.001 when 'lb' then 0.45359237 when 'oz' then 0.028349523125
  end;
$$;

-- Says which packs are packed from a loose item, or that they no longer are.
create or replace function public.link_packs(
  p_loose_id uuid,
  p_pack_ids uuid[],
  p_is_linked boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.inventory_business_id();
begin
  if not exists (
    select 1 from public.product_variants
    where product_variants.id = p_loose_id and product_variants.business_id = v_business_id
      and product_variants.is_loose and product_variants.is_active
  ) then
    raise exception 'This loose item was not found in your shop' using detail = 'NOT_FOUND';
  end if;
  if p_is_linked and exists (
    select 1 from public.product_variants
    where product_variants.id = any (p_pack_ids)
      and (product_variants.is_loose or product_variants.is_branded
        or public.weight_in_kg(product_variants.weight_value, product_variants.weight_unit) is null)
  ) then
    raise exception 'Choose your own pack with a weight, like 500 g or 1 kg'
      using detail = 'NOT_A_PACK';
  end if;
  update public.product_variants
  set bulk_variant_id = case when p_is_linked then p_loose_id end,
    is_repacked_item = p_is_linked,
    updated_at = now()
  where product_variants.id = any (p_pack_ids)
    and product_variants.business_id = v_business_id
    and (p_is_linked or product_variants.bulk_variant_id = p_loose_id);
  if not found then
    raise exception 'This item was not found in your shop' using detail = 'NOT_FOUND';
  end if;
end;
$$;

-- Loose goods that were packed.
create table if not exists public.repacks (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.business_profiles (id) on delete cascade,
  -- Made by the page, so sending the same one twice saves it once.
  request_id uuid not null,
  -- The items may be deleted later, so these are copies and not references.
  loose_variant_id uuid not null,
  loose_name text not null,
  used_kg numeric(12, 3) not null,
  -- Each with its variant_id, name, label, quantity and kg.
  items jsonb not null,
  batch_number text not null,
  packed_on date not null,
  expires_on date,
  created_at timestamptz not null default now(),
  unique (business_id, request_id)
);
create index if not exists repacks_business_created_idx
  on public.repacks (business_id, created_at desc);

-- What was printed on the packs of an item: a repacked lot, or a factory's batch.
create table if not exists public.stock_batches (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.business_profiles (id) on delete cascade,
  variant_id uuid not null references public.product_variants (id) on delete cascade,
  batch_number text not null check (length(btrim(batch_number)) between 1 and 30),
  packed_on date not null,
  expires_on date check (expires_on > packed_on),
  repack_id uuid references public.repacks (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (variant_id, batch_number)
);
create index if not exists stock_batches_business_idx
  on public.stock_batches (business_id, created_at desc);
create index if not exists stock_batches_repack_idx on public.stock_batches (repack_id);

alter table public.repacks enable row level security;
alter table public.stock_batches enable row level security;
revoke all on public.repacks from anon, authenticated;
revoke all on public.stock_batches from anon, authenticated;
grant select on public.repacks to authenticated;
grant select on public.stock_batches to authenticated;
drop policy if exists "Businesses can read their own repacks" on public.repacks;
create policy "Businesses can read their own repacks"
  on public.repacks for select to authenticated
  using (business_id = (select public.inventory_business_id()));
drop policy if exists "Businesses can read their own batches" on public.stock_batches;
create policy "Businesses can read their own batches"
  on public.stock_batches for select to authenticated
  using (business_id = (select public.inventory_business_id()));

-- Turns loose kg into packs: the kg go out of stock and the packs come in, or nothing changes.
-- p_items has the variant_id and quantity of each pack.
create or replace function public.repack_bulk_stock(
  p_request_id uuid,
  p_loose_id uuid,
  p_items jsonb,
  p_batch_number text,
  p_packed_on date,
  p_expires_on date
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- Also keeps a purchase from changing the buying price at the same time.
  v_business_id uuid := public.lock_own_purchases();
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_batch text := nullif(btrim(p_batch_number), '');
  v_loose public.product_variants;
  v_loose_name text;
  v_repack public.repacks;
  v_items jsonb;
  v_used numeric;
  v_line record;
  v_changes jsonb := '[]'::jsonb;
begin
  select * into v_repack from public.repacks
  where repacks.business_id = v_business_id and repacks.request_id = p_request_id;
  if found then
    return jsonb_build_object('repack', to_jsonb(v_repack) - 'business_id', 'changes', v_changes);
  end if;

  if p_packed_on is null or p_packed_on not between '2000-01-01' and v_today then
    raise exception 'The packing date cannot be after today' using detail = 'INVALID_DATE';
  end if;
  if p_expires_on <= p_packed_on then
    raise exception 'The best-before date must be after the packing date'
      using detail = 'INVALID_DATE';
  end if;
  if length(v_batch) > 30 then
    raise exception 'The batch number is too long' using detail = 'INVALID_BATCH';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Enter how many packs you made' using detail = 'EMPTY_BILL';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) as item
    where coalesce((item ->> 'quantity')::numeric, 0) not between 1 and 99999
      or (item ->> 'quantity')::numeric % 1 <> 0
  ) or (
    select count(distinct item ->> 'variant_id') from jsonb_array_elements(p_items) as item
  ) <> jsonb_array_length(p_items) then
    raise exception 'Every pack needs a whole number' using detail = 'INVALID_QUANTITY';
  end if;

  -- Always the same order as a sale, so the two cannot block each other.
  perform 1 from public.product_variants
  where product_variants.business_id = v_business_id
    and (product_variants.id = p_loose_id or product_variants.id in (
      select (item ->> 'variant_id')::uuid from jsonb_array_elements(p_items) as item
    ))
  order by product_variants.id
  for update;

  select * into v_loose from public.product_variants
  where product_variants.id = p_loose_id and product_variants.business_id = v_business_id
    and product_variants.is_loose and product_variants.is_active;
  if not found then
    raise exception 'This loose item was not found in your shop' using detail = 'NOT_FOUND';
  end if;
  select products.name into v_loose_name from public.products
  where products.id = v_loose.product_id;

  select
    jsonb_agg(
      jsonb_build_object(
        'variant_id', line.id, 'name', line.name, 'label', line.label,
        'quantity', line.quantity, 'kg', trim_scale(line.quantity * line.one_kg)
      )
      order by line.position
    ),
    round(sum(line.quantity * line.one_kg), 3)
  into v_items, v_used
  from (
    select product_variants.id, products.name, product_variants.label, entry.position,
      (entry.item ->> 'quantity')::integer as quantity,
      public.weight_in_kg(product_variants.weight_value, product_variants.weight_unit)
        * product_variants.pack_quantity as one_kg
    from jsonb_array_elements(p_items) with ordinality as entry (item, position)
    join public.product_variants on product_variants.id = (entry.item ->> 'variant_id')::uuid
    join public.products on products.id = product_variants.product_id
    where product_variants.business_id = v_business_id
      and product_variants.is_active
      and product_variants.bulk_variant_id = p_loose_id
      and public.weight_in_kg(product_variants.weight_value, product_variants.weight_unit)
        is not null
  ) as line;
  if coalesce(jsonb_array_length(v_items), 0) <> jsonb_array_length(p_items) then
    raise exception 'A pack is no longer packed from %', v_loose_name using detail = 'NOT_FOUND';
  end if;
  if v_used > v_loose.stock_quantity then
    raise exception 'These packs need % kg, but only % kg of % is left',
      trim_scale(v_used), trim_scale(v_loose.stock_quantity), v_loose_name
      using detail = 'INSUFFICIENT_STOCK';
  end if;

  insert into public.repacks (
    business_id, request_id, loose_variant_id, loose_name, used_kg, items, batch_number,
    packed_on, expires_on
  )
  values (
    v_business_id, p_request_id, p_loose_id, v_loose_name, v_used, v_items,
    -- The next free one of the day.
    coalesce(v_batch, 'P' || to_char(p_packed_on, 'YYMMDD') || '-' || (
      select count(*) + 1 from public.repacks
      where repacks.business_id = v_business_id and repacks.packed_on = p_packed_on
    )),
    p_packed_on, p_expires_on
  )
  returning * into v_repack;

  v_changes := jsonb_build_array(
    public.adjust_variant_stock(p_loose_id, -v_used, 'ADJUSTMENT')
  );
  for v_line in
    select (item ->> 'variant_id')::uuid as variant_id, (item ->> 'quantity')::integer as quantity,
      (item ->> 'kg')::numeric as kg
    from jsonb_array_elements(v_items) as item
    order by 1
  loop
    update public.product_variants
    set
      -- What the loose goods in it cost. Stays as it was when that is not known.
      cost_rupees = case
        when v_loose.cost_rupees is null then product_variants.cost_rupees
        else greatest(round(v_loose.cost_rupees * v_line.kg / v_line.quantity, 2), 0.01)
      end,
      shelf_life_days = case
        when p_expires_on - p_packed_on between 1 and 3650 then p_expires_on - p_packed_on
        else product_variants.shelf_life_days
      end
    where product_variants.id = v_line.variant_id;
    insert into public.stock_batches (
      business_id, variant_id, batch_number, packed_on, expires_on, repack_id
    )
    values (
      v_business_id, v_line.variant_id, v_repack.batch_number, p_packed_on, p_expires_on,
      v_repack.id
    )
    on conflict (variant_id, batch_number) do update
    set packed_on = excluded.packed_on, expires_on = excluded.expires_on,
      repack_id = excluded.repack_id;
    v_changes := v_changes || jsonb_build_array(
      public.adjust_variant_stock(v_line.variant_id, v_line.quantity, 'ADJUSTMENT')
    );
  end loop;
  return jsonb_build_object('repack', to_jsonb(v_repack) - 'business_id', 'changes', v_changes);
end;
$$;

-- Remembers what is printed on the packs of a batch.
create or replace function public.save_batch(
  p_variant_ids uuid[],
  p_batch_number text,
  p_packed_on date,
  p_expires_on date
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if length(btrim(coalesce(p_batch_number, ''))) not between 1 and 30 then
    raise exception 'Enter the batch number, up to 30 letters' using detail = 'INVALID_BATCH';
  end if;
  if p_packed_on is null
    or p_packed_on not between '2000-01-01' and (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'The packing date cannot be after today' using detail = 'INVALID_DATE';
  end if;
  if p_expires_on <= p_packed_on then
    raise exception 'The best-before date must be after the packing date'
      using detail = 'INVALID_DATE';
  end if;
  insert into public.stock_batches (business_id, variant_id, batch_number, packed_on, expires_on)
  select product_variants.business_id, product_variants.id, btrim(p_batch_number), p_packed_on,
    p_expires_on
  from public.product_variants
  where product_variants.id = any (p_variant_ids)
    and product_variants.business_id = public.inventory_business_id()
  on conflict (variant_id, batch_number) do update
  set packed_on = excluded.packed_on, expires_on = excluded.expires_on;
  if not found then
    raise exception 'This item was not found in your shop' using detail = 'NOT_FOUND';
  end if;
end;
$$;

-- The food licence number that must be on every pack.
create or replace function public.get_shop_fssai()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select nullif(btrim(business_profiles.fssai_number), '')
  from public.business_profiles
  where business_profiles.id = public.inventory_business_id();
$$;

create or replace function public.set_shop_fssai(p_number text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(p_number, '') !~ '^[0-9]{14}$' then
    raise exception 'An FSSAI license number has 14 digits' using detail = 'INVALID_FSSAI';
  end if;
  update public.business_profiles set fssai_number = p_number
  where business_profiles.id = public.inventory_business_id();
  if not found then
    raise exception 'Only business accounts can do this' using detail = 'NOT_A_BUSINESS';
  end if;
end;
$$;

-- Purchases can hold loose goods, like 25.5 kg.
do $$
begin
  if (
    select data_type from information_schema.columns
    where table_schema = 'public' and table_name = 'purchases' and column_name = 'unit_count'
  ) = 'integer' then
    alter table public.purchases alter column unit_count type numeric(12, 3);
  end if;
end;
$$;

-- As before, but a loose item can have a part of a kg.
create or replace function public.save_purchase(
  p_request_id uuid,
  p_supplier_name text,
  p_supplier_phone text,
  p_supplier_gstin text,
  p_bill_number text,
  p_bill_date date,
  p_prices_with_gst boolean,
  p_items jsonb,
  p_is_paid boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.lock_own_purchases();
  v_name text := btrim(regexp_replace(coalesce(p_supplier_name, ''), '\s+', ' ', 'g'));
  v_phone text := nullif(btrim(p_supplier_phone), '');
  v_gstin text := nullif(upper(btrim(p_supplier_gstin)), '');
  v_bill_number text := nullif(btrim(p_bill_number), '');
  v_purchase public.purchases;
  v_supplier public.suppliers;
  v_items jsonb;
  v_line record;
  v_changes jsonb := '[]'::jsonb;
begin
  select * into v_purchase from public.purchases
  where purchases.business_id = v_business_id and purchases.request_id = p_request_id;
  if found then
    return jsonb_build_object('purchase', to_jsonb(v_purchase) - 'business_id', 'changes', v_changes);
  end if;

  if length(v_name) not between 2 and 100 then
    raise exception 'Enter the supplier''s name' using detail = 'INVALID_NAME';
  end if;
  if v_phone !~ '^[0-9]{10}$' then
    raise exception 'Enter a 10-digit phone number' using detail = 'INVALID_PHONE';
  end if;
  if v_gstin !~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]{3}$' then
    raise exception 'This GST number is not right. It has 15 letters and numbers.'
      using detail = 'INVALID_GSTIN';
  end if;
  if length(v_bill_number) > 50 then
    raise exception 'The bill number is too long' using detail = 'INVALID_BILL_NUMBER';
  end if;
  if p_bill_date is null or p_bill_date < '2000-01-01'
    or p_bill_date > (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'The bill date cannot be after today' using detail = 'INVALID_DATE';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Add an item first' using detail = 'EMPTY_BILL';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) as item
    where coalesce((item ->> 'quantity')::numeric, 0) not between 0.001 and 99999
      or (item ->> 'quantity')::numeric <> round((item ->> 'quantity')::numeric, 3)
      or (
        (item ->> 'quantity')::numeric % 1 <> 0
        and not exists (
          select 1 from public.product_variants
          where product_variants.id = (item ->> 'variant_id')::uuid and product_variants.is_loose
        )
      )
      or coalesce((item ->> 'price')::numeric, 0) not between 0.01 and 999999
  ) or (
    select count(distinct item ->> 'variant_id') from jsonb_array_elements(p_items) as item
  ) <> jsonb_array_length(p_items) then
    raise exception 'Every item needs a quantity and a price' using detail = 'INVALID_QUANTITY';
  end if;

  insert into public.suppliers as existing (business_id, name, phone, gstin)
  values (v_business_id, v_name, v_phone, v_gstin)
  on conflict (business_id, lower(name)) do update
  set phone = coalesce(excluded.phone, existing.phone),
      gstin = coalesce(excluded.gstin, existing.gstin)
  returning * into v_supplier;

  if exists (
    select 1 from public.purchases
    where purchases.supplier_id = v_supplier.id
      and upper(purchases.bill_number) = upper(v_bill_number)
      and purchases.cancelled_at is null
  ) then
    raise exception 'Bill % from % is already saved', v_bill_number, v_supplier.name
      using detail = 'DUPLICATE_BILL';
  end if;

  -- The page works the amounts out the same way.
  select jsonb_agg(
    jsonb_build_object(
      'variant_id', line.variant_id,
      'name', line.name,
      'label', line.label,
      'quantity', line.quantity,
      'gst_rate', line.gst_rate,
      'hsn_code', line.hsn_code,
      'cost', greatest(round(line.total / line.quantity, 2), 0.01),
      'previous_cost', line.cost_rupees,
      'gst', case
        when p_prices_with_gst then round(line.total * line.rate / (100 + line.rate), 2)
        else line.total - line.amount
      end,
      'total', line.total
    )
    order by line.position
  )
  into v_items
  from (
    select
      product_variants.id as variant_id,
      products.name,
      product_variants.label,
      product_variants.cost_rupees,
      hsn_master.gst_rate,
      products.hsn_code,
      entry.position,
      amounts.quantity,
      amounts.amount,
      amounts.rate,
      case
        when p_prices_with_gst then amounts.amount
        else round(amounts.amount * (100 + amounts.rate) / 100, 2)
      end as total
    from jsonb_array_elements(p_items) with ordinality as entry (item, position)
    join public.product_variants on product_variants.id = (entry.item ->> 'variant_id')::uuid
    join public.products on products.id = product_variants.product_id
    left join public.hsn_master on hsn_master.hsn_code = products.hsn_code
    cross join lateral (
      select
        trim_scale((entry.item ->> 'quantity')::numeric) as quantity,
        round(
          round((entry.item ->> 'price')::numeric, 2) * (entry.item ->> 'quantity')::numeric, 2
        ) as amount,
        coalesce(hsn_master.gst_rate, 0) as rate
    ) as amounts
    where product_variants.business_id = v_business_id and product_variants.is_active
  ) as line;
  if coalesce(jsonb_array_length(v_items), 0) <> jsonb_array_length(p_items) then
    raise exception 'An item is no longer in your shop' using detail = 'NOT_FOUND';
  end if;

  insert into public.purchases (
    business_id, request_id, supplier_id, supplier_name, bill_number, bill_date, items,
    unit_count, gst_rupees, total_rupees, is_paid
  )
  select v_business_id, p_request_id, v_supplier.id, v_supplier.name, v_bill_number, p_bill_date,
    v_items, sum((item ->> 'quantity')::numeric), sum((item ->> 'gst')::numeric),
    sum((item ->> 'total')::numeric), coalesce(p_is_paid, false)
  from jsonb_array_elements(v_items) as item
  returning * into v_purchase;

  -- Always the same order as a sale, so the two cannot block each other.
  for v_line in
    select (item ->> 'variant_id')::uuid as variant_id, (item ->> 'quantity')::numeric as quantity,
      (item ->> 'cost')::numeric as cost
    from jsonb_array_elements(v_items) as item
    order by 1
  loop
    update public.product_variants set cost_rupees = v_line.cost
    where product_variants.id = v_line.variant_id;
    v_changes := v_changes || jsonb_build_array(
      public.adjust_variant_stock(v_line.variant_id, v_line.quantity, 'RESTOCK')
    );
  end loop;

  return jsonb_build_object('purchase', to_jsonb(v_purchase) - 'business_id', 'changes', v_changes);
end;
$$;

create or replace function public.cancel_purchase(p_purchase_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.lock_own_purchases();
  v_purchase public.purchases;
  v_line record;
  v_variant public.product_variants;
  v_changes jsonb := '[]'::jsonb;
begin
  select * into v_purchase from public.purchases
  where purchases.id = p_purchase_id and purchases.business_id = v_business_id;
  if not found then
    raise exception 'This purchase was not found' using detail = 'NOT_FOUND';
  end if;
  if v_purchase.cancelled_at is not null then
    raise exception 'This purchase is already cancelled' using detail = 'ALREADY_CANCELLED';
  end if;

  for v_line in
    select (item ->> 'variant_id')::uuid as variant_id, (item ->> 'quantity')::numeric as quantity,
      (item ->> 'cost')::numeric as cost, (item ->> 'previous_cost')::numeric as previous_cost,
      item ->> 'name' as name, item ->> 'label' as label
    from jsonb_array_elements(v_purchase.items) as item
    order by 1
  loop
    select * into v_variant from public.product_variants
    where product_variants.id = v_line.variant_id for update;
    -- Deleted from the shop since then.
    continue when not found;
    if v_variant.stock_quantity < v_line.quantity then
      raise exception 'Some of % (%) are already sold: % left, but % came with this purchase',
        v_line.name, v_line.label, trim_scale(v_variant.stock_quantity), v_line.quantity
        using detail = 'INSUFFICIENT_STOCK';
    end if;
    update public.product_variants set cost_rupees = v_line.previous_cost
    where product_variants.id = v_line.variant_id
      and product_variants.cost_rupees = v_line.cost
      and not exists (
        select 1 from public.purchases as later
        where later.business_id = v_business_id
          and later.cancelled_at is null
          and later.created_at > v_purchase.created_at
          and later.items @> jsonb_build_array(jsonb_build_object('variant_id', v_line.variant_id))
      );
    v_changes := v_changes || jsonb_build_array(
      public.adjust_variant_stock(v_line.variant_id, -v_line.quantity, 'ADJUSTMENT')
    );
  end loop;

  update public.purchases set cancelled_at = now() where purchases.id = v_purchase.id;
  return v_changes;
end;
$$;

-- As before, and with the carton, the days it stays good and whether it is loose, so the buyer's
-- new item is the same.
create or replace function public.read_shared_bill(p_code uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.inventory_business_id();
  v_sale public.sales;
  v_order public.orders;
  v_seller public.business_profiles;
  v_number text;
  v_created_at timestamptz;
  v_total numeric;
  v_lines jsonb;
  v_items jsonb;
  v_name text;
  v_phone text;
  v_gstin text;
begin
  if v_business_id is null then
    raise exception 'Only business accounts can scan bills' using detail = 'NOT_A_BUSINESS';
  end if;

  select * into v_sale from public.sales where sales.id = p_code;
  if found then
    v_number := coalesce(v_sale.bill_number, 'BILL-' || upper(left(v_sale.id::text, 8)));
    v_created_at := v_sale.created_at;
    v_total := v_sale.total_rupees - (
      select coalesce(sum(refunds.amount_rupees), 0) from public.refunds
      where refunds.sale_id = v_sale.id
    );
    -- Without what was returned.
    select jsonb_agg(
      jsonb_build_object(
        'variant_id', sold.item ->> 'variant_id',
        'name', sold.item ->> 'name',
        'label', sold.item ->> 'label',
        'quantity', (sold.item ->> 'quantity')::integer - back.quantity,
        'amount', (sold.item ->> 'price')::numeric * (sold.item ->> 'quantity')::integer
          - coalesce((sold.item ->> 'discount')::numeric, 0) - back.amount,
        'gst_rate', (sold.item ->> 'gst_rate')::numeric,
        'hsn_code', sold.item ->> 'hsn_code'
      )
      order by sold.position
    )
    into v_lines
    from jsonb_array_elements(v_sale.items) with ordinality as sold (item, position)
    cross join lateral (
      select
        coalesce(sum((returned.item ->> 'quantity')::integer), 0) as quantity,
        coalesce(sum((returned.item ->> 'amount')::numeric), 0) as amount
      from public.refunds, jsonb_array_elements(refunds.items) as returned (item)
      where refunds.sale_id = v_sale.id
        and returned.item ->> 'variant_id' = sold.item ->> 'variant_id'
    ) as back
    where (sold.item ->> 'quantity')::integer > back.quantity;
    if v_lines is null then
      raise exception 'Everything on this bill was returned' using detail = 'NOTHING_LEFT';
    end if;
  else
    select * into v_order from public.orders where orders.id = p_code;
    if not found then
      raise exception 'This bill was not found' using detail = 'NOT_FOUND';
    end if;
    if v_order.status in ('rejected', 'cancelled') then
      raise exception 'This order was cancelled' using detail = 'CANCELLED';
    end if;
    if v_order.status = 'pending' then
      raise exception 'The shop has not accepted this order yet' using detail = 'NOT_ACCEPTED';
    end if;
    v_number := v_order.order_number;
    v_created_at := v_order.created_at;
    v_total := v_order.total_amount;
    select jsonb_agg(
      jsonb_build_object(
        'variant_id', order_items.variant_id,
        'name', order_items.product_name,
        'label', order_items.variant_label,
        'quantity', order_items.quantity::integer,
        -- The coupon is shared between the items.
        'amount', order_items.total_price * (1 - v_order.discount_amount
          / nullif(greatest(v_order.subtotal, v_order.discount_amount), 0)),
        'gst_rate', order_items.gst_rate,
        'hsn_code', order_items.hsn_code
      )
      order by order_items.created_at, order_items.id
    )
    into v_lines
    from public.order_items
    where order_items.order_id = v_order.id and order_items.quantity >= 1;
  end if;

  select * into v_seller from public.business_profiles
  where business_profiles.id = coalesce(v_sale.business_id, v_order.business_id);
  if v_seller.id = v_business_id then
    raise exception 'This is your own bill. The shop that bought from you scans it.'
      using detail = 'OWN_BILL';
  end if;
  -- As save_purchase wants them; anything else is left empty.
  v_name := left(btrim(regexp_replace(v_seller.business_name, '\s+', ' ', 'g')), 100);
  v_phone := right(regexp_replace(coalesce(v_seller.contact_phone, ''), '\D', '', 'g'), 10);
  v_gstin := upper(btrim(coalesce(v_seller.gstin, '')));

  select jsonb_agg(
    jsonb_build_object(
      'seller_variant_id', line.item ->> 'variant_id',
      'seller_product_id', products.id,
      -- The shop's own item, when it chose one before.
      'variant_id', links.variant_id,
      'name', line.item ->> 'name',
      'label', coalesce(nullif(line.item ->> 'label', ''), packs.label, 'Pack'),
      'barcode', packs.barcode_value,
      'barcode_format', packs.barcode_format,
      'weight_value', packs.weight_value,
      'weight_unit', packs.weight_unit,
      'pack_quantity', coalesce(packs.pack_quantity, 1),
      'carton_barcode', packs.carton_barcode,
      'carton_quantity', packs.carton_quantity,
      'shelf_life_days', packs.shelf_life_days,
      'is_loose', coalesce(packs.is_loose, false),
      'category', categories.name,
      'gst_rate', (line.item ->> 'gst_rate')::numeric,
      'hsn_code', line.item ->> 'hsn_code',
      'quantity', (line.item ->> 'quantity')::integer,
      -- What was paid for one, with GST and after discounts.
      'price', round((line.item ->> 'amount')::numeric / (line.item ->> 'quantity')::integer, 2)
    )
    order by line.position
  )
  into v_items
  from jsonb_array_elements(v_lines) with ordinality as line (item, position)
  left join public.product_variants as packs on packs.id = (line.item ->> 'variant_id')::uuid
  left join public.products on products.id = packs.product_id
  left join public.categories on categories.id = products.category_id
  left join public.purchase_item_links as links
    on links.business_id = v_business_id
    and links.seller_variant_id = (line.item ->> 'variant_id')::uuid;

  return jsonb_build_object(
    'bill_number', v_number,
    'bill_date', (v_created_at at time zone 'Asia/Kolkata')::date,
    'total', v_total,
    'seller_name', v_name,
    'seller_phone', case when v_phone ~ '^[0-9]{10}$' then v_phone end,
    'seller_gstin', case
      when v_gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]{3}$' then v_gstin
    end,
    'is_saved', exists (
      select 1 from public.purchases
      where purchases.business_id = v_business_id
        and lower(purchases.supplier_name) = lower(v_name)
        and upper(purchases.bill_number) = upper(v_number)
        and purchases.cancelled_at is null
    ),
    'items', coalesce(v_items, '[]'::jsonb)
  );
end;
$$;

-- What the shop bought from each supplier, the GST in it, and what is still to pay.
create or replace function public.get_supplier_ledger()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(to_jsonb(ledger) order by ledger.due_total desc, lower(ledger.name)), '[]'::jsonb
  )
  from (
    select
      suppliers.id, suppliers.name, suppliers.phone, suppliers.gstin,
      count(purchases.id) as bill_count,
      coalesce(sum(purchases.total_rupees), 0) as total,
      coalesce(sum(purchases.gst_rupees), 0) as gst,
      count(purchases.id) filter (where not purchases.is_paid) as due_count,
      coalesce(sum(purchases.total_rupees) filter (where not purchases.is_paid), 0) as due_total,
      max(purchases.bill_date) as last_bill_date
    from public.suppliers
    left join public.purchases
      on purchases.supplier_id = suppliers.id and purchases.cancelled_at is null
    where suppliers.business_id = public.inventory_business_id()
    group by suppliers.id
  ) as ledger;
$$;

-- Only through create_product_with_gst, which also checks the barcodes.
revoke execute on function public.create_product_with_variants(jsonb, jsonb)
  from public, anon, authenticated;
revoke execute on function public.check_variant_codes() from public, anon, authenticated;
revoke execute on function public.is_gtin(text) from public, anon;
revoke execute on function public.weight_in_kg(numeric, text) from public, anon;
revoke execute on function public.set_variant_codes(uuid, text, text, integer, integer) from public, anon;
revoke execute on function public.link_packs(uuid, uuid[], boolean) from public, anon;
revoke execute on function public.repack_bulk_stock(uuid, uuid, jsonb, text, date, date) from public, anon;
revoke execute on function public.save_batch(uuid[], text, date, date) from public, anon;
revoke execute on function public.get_shop_fssai() from public, anon;
revoke execute on function public.set_shop_fssai(text) from public, anon;
revoke execute on function public.get_supplier_ledger() from public, anon;
grant execute on function public.is_gtin(text) to authenticated;
grant execute on function public.weight_in_kg(numeric, text) to authenticated;
grant execute on function public.set_variant_codes(uuid, text, text, integer, integer) to authenticated;
grant execute on function public.link_packs(uuid, uuid[], boolean) to authenticated;
grant execute on function public.repack_bulk_stock(uuid, uuid, jsonb, text, date, date) to authenticated;
grant execute on function public.save_batch(uuid[], text, date, date) to authenticated;
grant execute on function public.get_shop_fssai() to authenticated;
grant execute on function public.set_shop_fssai(text) to authenticated;
grant execute on function public.get_supplier_ledger() to authenticated;

commit;

notify pgrst, 'reload schema';
