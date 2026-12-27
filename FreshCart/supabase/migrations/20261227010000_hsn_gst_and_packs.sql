-- GST from a shared HSN list, prices with or without GST, and boxes that hold several units.
-- Needs 20261226060000_edit_stock_and_price.sql. Safe to run more than once.
begin;

-- The tax list, shared by all shops. Shops can only read it: change a rate here and every product
-- with that code follows.
create table if not exists public.hsn_master (
  hsn_code text primary key check (hsn_code ~ '^[0-9]{4,8}$'),
  description text not null check (btrim(description) <> ''),
  gst_rate numeric(5, 2) not null check (gst_rate between 0 and 100),
  cgst_rate numeric(5, 2) generated always as (gst_rate / 2) stored,
  sgst_rate numeric(5, 2) generated always as (gst_rate / 2) stored,
  igst_rate numeric(5, 2) generated always as (gst_rate) stored,
  created_at timestamptz not null default now()
);
alter table public.hsn_master enable row level security;
revoke all on public.hsn_master from anon, authenticated;
grant select on public.hsn_master to authenticated;
drop policy if exists "Signed-in users can read HSN codes" on public.hsn_master;
create policy "Signed-in users can read HSN codes"
  on public.hsn_master for select to authenticated using (true);

-- Rates from the consolidated GST rate chart of goods, as amended up to 31 March 2026
-- (Notifications 9/2025 and 10/2025-Central Tax (Rate)). The 12% and 28% rates ended for these
-- goods on 22 September 2025.
-- A code holds one rate, but staples are 0% loose and 5% pre-packed. So the 4-digit code is the
-- loose item and a longer code under it is the pre-packed one.
-- A row that is already there is kept, so corrections survive running this again.
insert into public.hsn_master (hsn_code, description, gst_rate)
values
  -- Fresh food
  ('0207', 'Chicken and other poultry meat, fresh or chilled', 0),
  ('0302', 'Fish, fresh or chilled', 0),
  ('0701', 'Potatoes, fresh', 0),
  ('0702', 'Tomatoes, fresh', 0),
  ('0703', 'Onions, shallots and garlic, fresh', 0),
  ('0704', 'Cabbage and cauliflower, fresh', 0),
  ('0706', 'Carrots, beetroot and radish, fresh', 0),
  ('0707', 'Cucumber, fresh', 0),
  ('0708', 'Beans and green peas, fresh', 0),
  ('0709', 'Other fresh vegetables (brinjal, okra, gourds, spinach, chillies)', 0),
  ('0714', 'Tapioca, yam and sweet potato, fresh', 0),
  ('0801', 'Coconut, fresh or dried', 0),
  ('0803', 'Bananas and plantains', 0),
  ('0804', 'Mangoes, pineapples and guavas, fresh', 0),
  ('0805', 'Oranges, lemons and other citrus fruit, fresh', 0),
  ('0806', 'Grapes, fresh', 0),
  ('0808', 'Apples and pears, fresh', 0),
  ('09101110', 'Ginger, fresh', 0),
  ('09103010', 'Turmeric, fresh', 0),
  -- Dairy, eggs and honey
  ('0401', 'Milk (fresh, pasteurised or UHT)', 0),
  ('040210', 'Milk powder', 5),
  ('0403', 'Curd, lassi and buttermilk, loose', 0),
  ('040390', 'Curd, lassi and buttermilk, pre-packed', 5),
  ('0405', 'Butter and ghee', 5),
  ('0406', 'Paneer', 0),
  ('040690', 'Cheese', 5),
  ('0407', 'Eggs', 0),
  ('0409', 'Honey, loose', 0),
  ('04090000', 'Honey, pre-packed', 5),
  -- Rice, grains, flour and pulses
  ('1006', 'Rice, loose', 0),
  ('10063090', 'Rice, pre-packed (matta, ponni, basmati)', 5),
  ('1001', 'Wheat, loose', 0),
  ('1008', 'Millets (ragi, bajra, jowar), loose', 0),
  ('100829', 'Millets (ragi, bajra, jowar), pre-packed', 5),
  ('1101', 'Wheat flour (atta, maida), loose', 0),
  ('11010000', 'Wheat flour (atta, maida), pre-packed', 5),
  ('1102', 'Rice flour and other cereal flour, loose', 0),
  ('110290', 'Rice flour and other cereal flour, pre-packed', 5),
  ('1103', 'Rava, suji and dalia, loose', 0),
  ('110311', 'Rava, suji and dalia, pre-packed', 5),
  ('110412', 'Oats', 5),
  ('1106', 'Gram flour (besan, kadalamavu), loose', 0),
  ('110610', 'Gram flour (besan, kadalamavu), pre-packed', 5),
  ('0713', 'Dal and pulses, loose', 0),
  ('071310', 'Dried peas, pre-packed', 5),
  ('071320', 'Chickpeas and chana dal, pre-packed', 5),
  ('071331', 'Green gram (moong) and black gram (urad) dal, pre-packed', 5),
  ('071340', 'Masoor dal, pre-packed', 5),
  ('071360', 'Toor dal, pre-packed', 5),
  ('071390', 'Other dal and pulses, pre-packed', 5),
  ('1904', 'Puffed and flattened rice (pori, aval), loose', 0),
  ('190410', 'Corn flakes, puffed and flattened rice (pori, aval), pre-packed', 5),
  -- Sugar, salt, spices, nuts and dried fruit
  ('1701', 'Jaggery, loose', 0),
  ('170114', 'Jaggery, pre-packed', 5),
  ('170199', 'Sugar', 5),
  ('2501', 'Salt', 0),
  ('0813', 'Tamarind, dried', 0),
  ('0904', 'Pepper and dried or powdered chilli', 5),
  ('0906', 'Cinnamon', 5),
  ('0907', 'Cloves', 5),
  ('0908', 'Cardamom and nutmeg', 5),
  ('0909', 'Coriander, cumin and fennel', 5),
  ('091030', 'Turmeric, dried or powder', 5),
  ('091099', 'Masala powders and other spices', 5),
  ('080132', 'Cashew nuts', 5),
  ('080212', 'Almonds, dried', 5),
  ('080410', 'Dates, dried', 5),
  ('080620', 'Raisins', 5),
  -- Oils
  ('15131900', 'Coconut oil', 5),
  ('1507', 'Soya bean oil', 5),
  ('1508', 'Groundnut oil', 5),
  ('1509', 'Olive oil', 5),
  ('1511', 'Palm oil', 5),
  ('1512', 'Sunflower oil', 5),
  ('1514', 'Mustard oil', 5),
  ('151550', 'Sesame (gingelly) oil', 5),
  ('1516', 'Vanaspati', 5),
  -- Packaged food and drinks
  ('1905', 'Bread, chapati, parotta and pappadam', 0),
  ('19053100', 'Sweet biscuits', 5),
  ('190590', 'Cakes, salted biscuits and other bakery items', 5),
  ('19054000', 'Rusk', 5),
  ('1704', 'Sweets and candy, without cocoa', 5),
  ('1806', 'Chocolate', 5),
  ('1901', 'Malt drinks and baby food', 5),
  ('1902', 'Noodles, pasta and vermicelli', 5),
  ('2001', 'Pickles', 5),
  ('2007', 'Jam', 5),
  ('2008', 'Roasted or salted nuts and prepared fruit', 5),
  ('2009', 'Fruit juice', 5),
  ('0901', 'Coffee powder, roasted', 5),
  ('2101', 'Instant coffee and tea', 5),
  ('0902', 'Tea', 5),
  ('2102', 'Yeast and baking powder', 5),
  ('2103', 'Sauces, ketchup, mayonnaise and curry paste', 5),
  ('2104', 'Soup mixes', 5),
  ('2105', 'Ice cream', 5),
  ('2106', 'Idli and dosa batter and other prepared food', 5),
  ('210690', 'Namkeen, mixture and bhujia', 5),
  ('2201', 'Packaged drinking water and plain soda', 5),
  ('220210', 'Soft drinks and sweetened or flavoured soda', 40),
  ('22029920', 'Fruit drinks, not carbonated', 5),
  ('22029930', 'Milk drinks', 5),
  ('22029990', 'Energy and caffeinated drinks', 40),
  ('2209', 'Vinegar', 18),
  -- Personal care
  ('330491', 'Talcum powder and face powder', 5),
  ('330499', 'Face cream, lotion and sunscreen', 18),
  ('330510', 'Shampoo', 5),
  ('330590', 'Hair oil', 5),
  ('330610', 'Toothpaste and tooth powder', 5),
  ('330690', 'Mouthwash', 18),
  ('330710', 'Shaving cream and aftershave', 5),
  ('330720', 'Deodorant', 18),
  ('340111', 'Bath soap', 5),
  ('340130', 'Body wash and liquid hand wash', 18),
  ('960321', 'Toothbrush', 5),
  ('96190010', 'Sanitary pads', 0),
  ('96190030', 'Baby diapers', 5),
  -- Household
  ('340119', 'Washing soap and dishwash bar', 18),
  ('3402', 'Detergent powder, dishwash liquid and cleaners', 18),
  ('33074100', 'Agarbatti and dhoop', 5),
  ('330749', 'Room freshener', 18),
  ('3406', 'Candles', 5),
  ('3605', 'Matches', 5),
  ('380891', 'Mosquito repellent and insect spray', 18),
  ('380894', 'Disinfectant and phenyl', 18),
  ('4818', 'Tissue paper and napkins', 18),
  ('732310', 'Steel scrubber', 18),
  ('8506', 'Batteries', 18),
  ('96031000', 'Broom', 0),
  ('9608', 'Pens', 18),
  ('9609', 'Pencils and chalk', 0)
on conflict (hsn_code) do nothing;

-- No code means the shop has not set the GST yet.
alter table public.products
  add column if not exists hsn_code text references public.hsn_master (hsn_code) on update cascade,
  add column if not exists is_tax_inclusive boolean not null default true;
alter table public.products drop constraint if exists products_tax_needs_hsn_check;
alter table public.products add constraint products_tax_needs_hsn_check
  check (is_tax_inclusive or hsn_code is not null);
create index if not exists products_hsn_code_idx on public.products (hsn_code);

-- price_rupees stays what the customer pays, so the bill, the online cart and the labels need no
-- change. When GST is added on top, base_price_rupees is the shop's price before GST.
-- One barcode per shop is already enforced by product_variants_business_barcode_key.
alter table public.product_variants
  add column if not exists pack_quantity integer not null default 1,
  add column if not exists base_price_rupees numeric(12, 2);
alter table public.product_variants drop constraint if exists product_variants_pack_quantity_check;
alter table public.product_variants add constraint product_variants_pack_quantity_check
  check (pack_quantity between 1 and 10000);

-- Works out the customer prices of a product again after its GST has changed. Switching GST
-- between inside and on top keeps the number the shop typed.
create or replace function public.recalculate_product_prices(p_product_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.product_variants
  set
    price_rupees = case
      when products.is_tax_inclusive then product_variants.base_price_rupees
      else round(
        coalesce(product_variants.base_price_rupees, product_variants.price_rupees)
          * (100 + hsn_master.gst_rate) / 100, 2)
    end,
    base_price_rupees = case
      when products.is_tax_inclusive then null
      else coalesce(product_variants.base_price_rupees, product_variants.price_rupees)
    end,
    updated_at = now()
  from public.products
  left join public.hsn_master on hsn_master.hsn_code = products.hsn_code
  where products.id = p_product_id
    and product_variants.product_id = products.id
    and (not products.is_tax_inclusive or product_variants.base_price_rupees is not null);
$$;

create or replace function public.product_tax_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.recalculate_product_prices(new.id);
  return null;
end;
$$;
drop trigger if exists products_tax_changed on public.products;
create trigger products_tax_changed
  after update of hsn_code, is_tax_inclusive on public.products
  for each row
  when (old.hsn_code is distinct from new.hsn_code
    or old.is_tax_inclusive is distinct from new.is_tax_inclusive)
  execute function public.product_tax_changed();

create or replace function public.hsn_rate_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.recalculate_product_prices(products.id)
  from public.products
  where products.hsn_code = new.hsn_code
    and not products.is_tax_inclusive;
  return null;
end;
$$;
drop trigger if exists hsn_master_rate_changed on public.hsn_master;
create trigger hsn_master_rate_changed
  after update of gst_rate on public.hsn_master
  for each row
  when (old.gst_rate is distinct from new.gst_rate)
  execute function public.hsn_rate_changed();

create or replace function public.set_product_gst(
  p_product_id uuid,
  p_hsn_code text,
  p_is_tax_inclusive boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_is_tax_inclusive is null
    or not exists (select 1 from public.hsn_master where hsn_master.hsn_code = p_hsn_code) then
    raise exception 'Choose an HSN code from the list' using detail = 'INVALID_HSN';
  end if;
  update public.products
  set hsn_code = p_hsn_code, is_tax_inclusive = p_is_tax_inclusive
  where products.id = p_product_id
    and products.business_id = public.inventory_business_id();
  if not found then
    raise exception 'This product was not found in your shop' using detail = 'NOT_FOUND';
  end if;
end;
$$;

-- Saves a product with its packs and GST. If any part fails, nothing is saved.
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
  set pack_quantity = (item ->> 'pack_quantity')::integer
  from jsonb_array_elements(p_variants) as item
  where product_variants.product_id = v_product_id
    and product_variants.barcode_value = btrim(item ->> 'barcode_value')
    and item ->> 'pack_quantity' is not null;

  perform public.set_product_gst(
    v_product_id, p_product ->> 'hsn_code', (p_product ->> 'is_tax_inclusive')::boolean
  );
  return v_product_id;
end;
$$;

-- As before, but p_price is the price before GST when the product's GST is added on top.
create or replace function public.set_variant_price(p_variant_id uuid, p_price numeric)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_variant public.product_variants;
begin
  if p_price is null or round(p_price, 2) <= 0 or p_price > 999999 then
    raise exception 'The price must be between 0.01 and 999999' using detail = 'INVALID_PRICE';
  end if;

  update public.product_variants
  set
    base_price_rupees = case when not products.is_tax_inclusive then round(p_price, 2) end,
    price_rupees = case
      when products.is_tax_inclusive then round(p_price, 2)
      else round(round(p_price, 2) * (100 + hsn_master.gst_rate) / 100, 2)
    end,
    updated_at = now()
  from public.products
  left join public.hsn_master on hsn_master.hsn_code = products.hsn_code
  where product_variants.id = p_variant_id
    and product_variants.business_id = public.inventory_business_id()
    and products.id = product_variants.product_id
  returning product_variants.* into v_variant;
  if not found then
    raise exception 'This item was not found in your shop' using detail = 'NOT_FOUND';
  end if;
  return to_jsonb(v_variant);
end;
$$;

-- Opens one box from stock: one box less, and its units more.
create or replace function public.open_carton(p_carton_id uuid, p_unit_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pack_quantity integer;
begin
  -- Always the same order, so two devices cannot block each other.
  perform 1
  from public.product_variants
  where product_variants.id in (p_carton_id, p_unit_id)
    and product_variants.business_id = public.inventory_business_id()
  order by product_variants.id
  for update;

  select carton.pack_quantity into v_pack_quantity
  from public.product_variants as carton
  join public.product_variants as unit on unit.product_id = carton.product_id
  where carton.id = p_carton_id
    and unit.id = p_unit_id
    and carton.business_id = public.inventory_business_id()
    and carton.is_active
    and unit.is_active
    and carton.pack_quantity > 1
    and unit.pack_quantity = 1;
  if not found then
    raise exception 'This box cannot be opened into that item' using detail = 'NOT_FOUND';
  end if;

  return jsonb_build_array(
    public.adjust_variant_stock(p_carton_id, -1, 'ADJUSTMENT'),
    public.adjust_variant_stock(p_unit_id, v_pack_quantity, 'ADJUSTMENT')
  );
end;
$$;

-- The shop's own GST number, for its bills.
create or replace function public.get_shop_gstin()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select nullif(btrim(business_profiles.gstin), '')
  from public.business_profiles
  where business_profiles.id = public.inventory_business_id();
$$;

-- Copies the rate and HSN code onto each item of a new bill, so an old bill stays right when a
-- rate changes.
create or replace function public.add_gst_to_sale()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select jsonb_agg(
    line.item
      || jsonb_build_object('gst_rate', hsn_master.gst_rate, 'hsn_code', products.hsn_code)
    order by line.position
  )
  into new.items
  from jsonb_array_elements(new.items) with ordinality as line (item, position)
  left join public.product_variants on product_variants.id = (line.item ->> 'variant_id')::uuid
  left join public.products on products.id = product_variants.product_id
  left join public.hsn_master on hsn_master.hsn_code = products.hsn_code;
  new.items := coalesce(new.items, '[]'::jsonb);
  return new;
end;
$$;
drop trigger if exists sales_add_gst on public.sales;
create trigger sales_add_gst
  before insert on public.sales
  for each row
  execute function public.add_gst_to_sale();

revoke execute on function public.recalculate_product_prices(uuid)
  from public, anon, authenticated;
revoke execute on function public.product_tax_changed() from public, anon, authenticated;
revoke execute on function public.hsn_rate_changed() from public, anon, authenticated;
revoke execute on function public.add_gst_to_sale() from public, anon, authenticated;
revoke execute on function public.set_product_gst(uuid, text, boolean) from public, anon;
revoke execute on function public.create_product_with_gst(jsonb, jsonb) from public, anon;
revoke execute on function public.set_variant_price(uuid, numeric) from public, anon;
revoke execute on function public.open_carton(uuid, uuid) from public, anon;
revoke execute on function public.get_shop_gstin() from public, anon;
grant execute on function public.set_product_gst(uuid, text, boolean) to authenticated;
grant execute on function public.create_product_with_gst(jsonb, jsonb) to authenticated;
grant execute on function public.set_variant_price(uuid, numeric) to authenticated;
grant execute on function public.open_carton(uuid, uuid) to authenticated;
grant execute on function public.get_shop_gstin() to authenticated;

commit;

notify pgrst, 'reload schema';
