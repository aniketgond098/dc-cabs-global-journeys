-- Rates transcribed from the co-founder supplied PanIndia Car Rates DC Cabs Web.docx.
-- Pricing is exact city + catalog model + trip type + effective-date scoped.
-- Airport transfers use the corresponding 4h/40km or 8h/80km package tier as
-- requested; the source document does not provide a separate airport fare table.

alter table public.pricing_rules
  add column if not exists vehicle_model text,
  add column if not exists night_halt_per_night numeric(12,2) not null default 0
    check (night_halt_per_night >= 0);

comment on column public.pricing_rules.vehicle_model is
  'Exact catalog model label; null legacy rules are not used by the model-specific quote API.';
comment on column public.pricing_rules.night_halt_per_night is
  'Rate-card overnight amount. Customer supplies the number of overnight halts; no day-count inference.';

do $$
begin
  if exists (
    select 1 from public.pricing_rules
    where internal_notes like 'DC Cabs Pan India rate card DOCX 2026-11-30%'
  ) then
    raise exception 'Pan India DOCX rate rows already exist; inspect existing quotes before reapplying.';
  end if;
end
$$;

-- Create service-city records only for cities that have rates in this document.
-- Mumbai and Pune already exist in the catalog; other cities are linked to
-- their Indian state/territory and use India Standard Time.
with region_rows(kind, code, name) as (values
  ('state'::public.region_kind, 'KA', 'Karnataka'),
  ('territory'::public.region_kind, 'DL', 'Delhi'),
  ('state'::public.region_kind, 'GJ', 'Gujarat'),
  ('state'::public.region_kind, 'WB', 'West Bengal'),
  ('state'::public.region_kind, 'TN', 'Tamil Nadu')
)
insert into public.regions (country_id, kind, code, name, is_active)
select country.id, region.kind, region.code, region.name, true
from region_rows region
join public.countries country on country.iso2 = 'IN' and country.is_active
on conflict (country_id, kind, name) do update
set code = excluded.code, is_active = true, updated_at = now();

with city_rows(name, slug, region_name, region_kind, timezone) as (values
  ('Bengaluru', 'bengaluru', 'Karnataka', 'state'::public.region_kind, 'Asia/Kolkata'),
  ('Delhi', 'delhi', 'Delhi', 'territory'::public.region_kind, 'Asia/Kolkata'),
  ('Ahmedabad', 'ahmedabad', 'Gujarat', 'state'::public.region_kind, 'Asia/Kolkata'),
  ('Kolkata', 'kolkata', 'West Bengal', 'state'::public.region_kind, 'Asia/Kolkata'),
  ('Chennai', 'chennai', 'Tamil Nadu', 'state'::public.region_kind, 'Asia/Kolkata')
)
insert into public.cities (country_id, region_id, name, slug, timezone, is_active)
select country.id, region.id, city.name, city.slug, city.timezone, true
from city_rows city
join public.countries country on country.iso2 = 'IN' and country.is_active
join public.regions region on region.country_id = country.id
  and region.kind = city.region_kind and region.name = city.region_name
on conflict (country_id, slug) do update
set region_id = excluded.region_id, name = excluded.name, timezone = excluded.timezone,
  is_active = true, updated_at = now();

-- Airport representative points came from the application's public Photon/OSM
-- geocoder. They are map/routing endpoints, not fare inputs.
with airport_rows(city_slug, name, latitude, longitude) as (values
  ('pune', 'Pune International Airport', 18.580375::numeric, 73.918227::numeric),
  ('bengaluru', 'Kempegowda International Airport', 13.197605::numeric, 77.707486::numeric),
  ('delhi', 'Indira Gandhi International Airport', 28.555422::numeric, 77.084807::numeric),
  ('ahmedabad', 'Sardar Vallabhbhai Patel International Airport', 23.075926::numeric, 72.630564::numeric),
  ('kolkata', 'Netaji Subhas Chandra Bose International Airport', 22.656462::numeric, 88.446725::numeric),
  ('chennai', 'Chennai International Airport', 12.993374::numeric, 80.172587::numeric)
)
insert into public.locations (city_id, kind, name, latitude, longitude, is_active)
select city.id, 'airport'::public.location_kind, airport.name,
  airport.latitude, airport.longitude, true
from airport_rows airport
join public.cities city on city.slug = airport.city_slug and city.is_active
on conflict (city_id, name) do update
set kind = 'airport', latitude = excluded.latitude, longitude = excluded.longitude,
  is_active = true, updated_at = now();

create or replace function public.resolve_vehicle_model_pricing_rule(
  p_vehicle_category_id uuid,
  p_vehicle_model text,
  p_trip_type public.trip_type,
  p_package_tier public.package_tier,
  p_origin_city_id uuid,
  p_at timestamptz,
  p_route_distance_km numeric
)
returns table (resolution_status text, pricing_rule_id uuid)
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_rule_id uuid;
begin
  if p_vehicle_category_id is null or nullif(trim(p_vehicle_model), '') is null
    or p_trip_type is null or p_package_tier is null or p_origin_city_id is null
    or p_at is null or p_route_distance_km is null then
    return query select 'ONLINE_PRICING_UNAVAILABLE'::text, null::uuid;
    return;
  end if;

  select r.id into v_rule_id
  from public.pricing_rules r
  where r.approval_status = 'approved'
    and r.is_active
    and r.vehicle_category_id = p_vehicle_category_id
    and r.vehicle_model = trim(p_vehicle_model)
    and r.trip_type = p_trip_type
    and r.package_tier = p_package_tier
    and r.origin_city_id = p_origin_city_id
    and r.origin_location_id is null
    and r.destination_city_id is null
    and r.destination_location_id is null
    and r.effective_from <= p_at
    and (r.effective_until is null or p_at < r.effective_until)
    and (p_trip_type <> 'airport_transfer' or r.included_km =
      case when p_route_distance_km <= 40 then 40 else 80 end)
  order by r.effective_from desc, r.created_at desc, r.id
  limit 1;

  if v_rule_id is null then
    return query select 'ONLINE_PRICING_UNAVAILABLE'::text, null::uuid;
  else
    return query select 'AVAILABLE'::text, v_rule_id;
  end if;
end
$$;

revoke all on function public.resolve_vehicle_model_pricing_rule(
  uuid, text, public.trip_type, public.package_tier, uuid, timestamptz, numeric
) from public, anon, authenticated;
grant execute on function public.resolve_vehicle_model_pricing_rule(
  uuid, text, public.trip_type, public.package_tier, uuid, timestamptz, numeric
) to service_role;

-- The customer catalog was explicitly requested to show the same vehicle
-- categories in every active Indian service city. Rate resolution below still
-- requires an exact city + model rule; unsupported prices remain unavailable.
insert into public.city_vehicle_categories (city_id, vehicle_category_id, is_available)
select city.id, category.id, true
from public.cities city
join public.countries country on country.id = city.country_id
  and country.iso2 = 'IN' and country.is_active
cross join public.vehicle_categories category
where city.is_active and category.is_active
on conflict (city_id, vehicle_category_id) do update
set is_available = true, updated_at = now();

-- Source labels are matched to the existing catalog names: “Crysta” to
-- Toyota Innova Crysta, “Toyota Hycross” to Toyota Innova Hycross,
-- “Camry Hybrid” to Toyota Camry, and “Merc E-Class New” to Mercedes E-Class.
with rate_rows(
  city_key, vehicle_model, local_4h, local_8h, extra_km, extra_hour,
  outstation_km, driver_allowance, night_halt
) as (values
  ('mumbai','Maruti Dzire',1400,2400,20,180,18,600,350),
  ('mumbai','Toyota Innova Crysta',2400,3400,25,350,25,600,350),
  ('mumbai','Toyota Innova Hycross',2500,4200,32,350,32,600,350),
  ('mumbai','Honda City',2000,3000,22,250,22,400,250),
  ('mumbai','Maruti Ciaz',2000,3000,22,250,22,400,250),
  ('mumbai','Kia Carens',2000,3000,22,250,22,400,250),
  ('mumbai','Maruti Ertiga',2000,3000,22,250,22,400,250),
  ('mumbai','Toyota Rumion',2000,3000,22,250,22,400,250),
  ('mumbai','Toyota Fortuner',4500,6500,55,550,55,600,350),
  ('mumbai','Toyota Camry',4500,6500,60,600,60,600,350),
  ('mumbai','Mercedes E-Class',6500,11500,110,1100,110,1000,700),
  ('mumbai','BMW 5 Series',6500,11000,105,1050,105,1000,700),
  ('mumbai','Kia Carnival',5500,9500,95,950,95,800,500),
  ('pune','Maruti Dzire',1500,2400,20,200,null,null,null),
  ('pune','Toyota Innova Crysta',2400,3400,28,280,null,null,null),
  ('bengaluru','Maruti Dzire',2000,2200,22,220,22,400,400),
  ('bengaluru','Toyota Innova Crysta',3000,3800,28,300,28,500,500),
  ('bengaluru','Toyota Innova Hycross',3800,4800,38,400,38,500,500),
  ('bengaluru','Honda City',2800,3500,25,250,25,400,400),
  ('delhi','Maruti Dzire',1800,2400,22,220,22,400,250),
  ('delhi','Toyota Innova Crysta',2200,3200,28,280,28,400,250),
  ('delhi','Toyota Innova Hycross',3000,4500,38,380,38,500,350),
  ('delhi','Honda City',2000,3000,25,250,25,400,250),
  ('delhi','Kia Carens',2000,3000,25,250,25,400,250),
  ('delhi','Toyota Fortuner',null,8000,80,800,80,800,500),
  ('kolkata','Maruti Dzire',2000,2600,22,220,22,400,250),
  ('kolkata','Toyota Innova Crysta',2800,3500,30,300,30,400,350),
  ('kolkata','Honda City',2400,3200,26,260,26,400,300),
  ('kolkata','Kia Carens',2400,3200,26,260,26,400,300),
  ('kolkata','Toyota Innova Hycross',3200,4500,38,380,38,500,400),
  ('kolkata','Toyota Fortuner',null,8000,80,800,80,800,500),
  ('chennai','Maruti Dzire',1800,2200,22,220,20,400,400),
  ('chennai','Toyota Innova Crysta',2800,4200,32,320,32,500,500),
  ('chennai','Honda City',2600,3500,28,280,28,450,450),
  ('chennai','Kia Carens',2600,3500,28,280,28,450,450),
  ('chennai','Toyota Innova Hycross',3500,5200,40,450,40,600,500),
  ('chennai','Toyota Fortuner',null,9500,80,800,80,800,650),
  ('ahmedabad','Maruti Dzire',1800,2400,20,200,20,450,250),
  ('ahmedabad','Toyota Innova Crysta',2400,3500,30,300,30,450,250),
  ('ahmedabad','Toyota Innova Hycross',3200,4200,35,350,35,500,350)
), city_matches as (
  select r.*, c.id as city_id
  from rate_rows r
  join public.cities c on lower(c.slug) in (r.city_key,
    case when r.city_key = 'bengaluru' then 'bangalore' else r.city_key end) and c.is_active
  join public.countries co on co.id = c.country_id and co.iso2 = 'IN' and co.is_active
), model_matches as (
  select cm.*, vc.id as category_id
  from city_matches cm
  join public.vehicle_categories vc on cm.vehicle_model = any(vc.models) and vc.is_active
  join public.city_vehicle_categories cv on cv.city_id = cm.city_id
    and cv.vehicle_category_id = vc.id and cv.is_available
)
insert into public.pricing_rules (
  vehicle_category_id, vehicle_model, trip_type, package_tier, origin_city_id,
  base_fare, included_hours, included_km, minimum_daily_km, extra_km_rate,
  extra_hour_rate, driver_allowance_per_day, night_halt_per_night,
  night_surcharge, airport_charge, tolls_charge, tax_rate_percent, currency_code,
  effective_from, effective_until, is_active, approval_status, internal_notes
)
select mm.category_id, mm.vehicle_model, 'local'::public.trip_type, p.tier::public.package_tier,
  mm.city_id, p.base_fare, p.hours, p.km, null, mm.extra_km, mm.extra_hour,
  0, 0, 0, 0, 0, 5, 'INR', transaction_timestamp(), null, true, 'approved',
  'DC Cabs Pan India rate card DOCX 2026-11-30; local; exact catalog model; GST 5%'
from model_matches mm
cross join lateral (values
  ('4hr_40km', mm.local_4h, 4::numeric, 40::numeric),
  ('8hr_80km', mm.local_8h, 8::numeric, 80::numeric)
) p(tier, base_fare, hours, km)
where p.base_fare is not null;

-- The customer requested automatic 4h/40km vs 8h/80km airport packages.
-- The source document gives airport service as a 4h/40km garage-to-garage
-- transfer but no separate airport fare table, so these rows use the matching
-- city/model package rate from its local rate card as the requested basis.
with rate_rows(city_key, vehicle_model, local_4h, local_8h, extra_km, extra_hour) as (values
  ('mumbai','Maruti Dzire',1400,2400,20,180),
  ('mumbai','Toyota Innova Crysta',2400,3400,25,350),
  ('mumbai','Toyota Innova Hycross',2500,4200,32,350),
  ('mumbai','Honda City',2000,3000,22,250),
  ('mumbai','Maruti Ciaz',2000,3000,22,250),
  ('mumbai','Kia Carens',2000,3000,22,250),
  ('mumbai','Maruti Ertiga',2000,3000,22,250),
  ('mumbai','Toyota Rumion',2000,3000,22,250),
  ('mumbai','Toyota Fortuner',4500,6500,55,550),
  ('mumbai','Toyota Camry',4500,6500,60,600),
  ('mumbai','Mercedes E-Class',6500,11500,110,1100),
  ('mumbai','BMW 5 Series',6500,11000,105,1050),
  ('mumbai','Kia Carnival',5500,9500,95,950),
  ('pune','Maruti Dzire',1500,2400,20,200),
  ('pune','Toyota Innova Crysta',2400,3400,28,280),
  ('bengaluru','Maruti Dzire',2000,2200,22,220),
  ('bengaluru','Toyota Innova Crysta',3000,3800,28,300),
  ('bengaluru','Toyota Innova Hycross',3800,4800,38,400),
  ('bengaluru','Honda City',2800,3500,25,250),
  ('delhi','Maruti Dzire',1800,2400,22,220),
  ('delhi','Toyota Innova Crysta',2200,3200,28,280),
  ('delhi','Toyota Innova Hycross',3000,4500,38,380),
  ('delhi','Honda City',2000,3000,25,250),
  ('delhi','Kia Carens',2000,3000,25,250),
  ('delhi','Toyota Fortuner',null,8000,80,800),
  ('kolkata','Maruti Dzire',2000,2600,22,220),
  ('kolkata','Toyota Innova Crysta',2800,3500,30,300),
  ('kolkata','Honda City',2400,3200,26,260),
  ('kolkata','Kia Carens',2400,3200,26,260),
  ('kolkata','Toyota Innova Hycross',3200,4500,38,380),
  ('kolkata','Toyota Fortuner',null,8000,80,800),
  ('chennai','Maruti Dzire',1800,2200,22,220),
  ('chennai','Toyota Innova Crysta',2800,4200,32,320),
  ('chennai','Honda City',2600,3500,28,280),
  ('chennai','Kia Carens',2600,3500,28,280),
  ('chennai','Toyota Innova Hycross',3500,5200,40,450),
  ('chennai','Toyota Fortuner',null,9500,80,800),
  ('ahmedabad','Maruti Dzire',1800,2400,20,200),
  ('ahmedabad','Toyota Innova Crysta',2400,3500,30,300),
  ('ahmedabad','Toyota Innova Hycross',3200,4200,35,350)
), city_matches as (
  select r.*, c.id as city_id
  from rate_rows r
  join public.cities c on lower(c.slug) in (r.city_key,
    case when r.city_key = 'bengaluru' then 'bangalore' else r.city_key end) and c.is_active
  join public.countries co on co.id = c.country_id and co.iso2 = 'IN' and co.is_active
), model_matches as (
  select cm.*, vc.id as category_id
  from city_matches cm
  join public.vehicle_categories vc on cm.vehicle_model = any(vc.models) and vc.is_active
  join public.city_vehicle_categories cv on cv.city_id = cm.city_id
    and cv.vehicle_category_id = vc.id and cv.is_available
)
insert into public.pricing_rules (
  vehicle_category_id, vehicle_model, trip_type, package_tier, origin_city_id,
  base_fare, included_hours, included_km, minimum_daily_km, extra_km_rate,
  extra_hour_rate, driver_allowance_per_day, night_halt_per_night,
  night_surcharge, airport_charge, tolls_charge, tax_rate_percent, currency_code,
  effective_from, effective_until, is_active, approval_status, internal_notes
)
select mm.category_id, mm.vehicle_model, 'airport_transfer'::public.trip_type,
  'airport_transfer'::public.package_tier, mm.city_id, p.base_fare, p.hours, p.km,
  null, mm.extra_km, mm.extra_hour, 0, 0, 0, 0, 0, 5, 'INR',
  transaction_timestamp(), null, true, 'approved',
  'DC Cabs Pan India rate card DOCX 2026-11-30; airport package uses corresponding local tier per customer instruction'
from model_matches mm
cross join lateral (values
  (mm.local_4h, 4::numeric, 40::numeric),
  (mm.local_8h, 8::numeric, 80::numeric)
) p(base_fare, hours, km)
where p.base_fare is not null;

with rate_rows(city_key, vehicle_model, outstation_km, driver_allowance, night_halt) as (values
  ('mumbai','Maruti Dzire',18,600,350), ('mumbai','Toyota Innova Crysta',25,600,350),
  ('mumbai','Toyota Innova Hycross',32,600,350), ('mumbai','Honda City',22,400,250),
  ('mumbai','Maruti Ciaz',22,400,250), ('mumbai','Kia Carens',22,400,250),
  ('mumbai','Maruti Ertiga',22,400,250), ('mumbai','Toyota Rumion',22,400,250),
  ('mumbai','Toyota Fortuner',55,600,350), ('mumbai','Toyota Camry',60,600,350),
  ('mumbai','Mercedes E-Class',110,1000,700), ('mumbai','BMW 5 Series',105,1000,700),
  ('mumbai','Kia Carnival',95,800,500),
  ('bengaluru','Maruti Dzire',22,400,400), ('bengaluru','Toyota Innova Crysta',28,500,500),
  ('bengaluru','Toyota Innova Hycross',38,500,500), ('bengaluru','Honda City',25,400,400),
  ('delhi','Maruti Dzire',22,400,250), ('delhi','Toyota Innova Crysta',28,400,250),
  ('delhi','Toyota Innova Hycross',38,500,350), ('delhi','Honda City',25,400,250),
  ('delhi','Kia Carens',25,400,250), ('delhi','Toyota Fortuner',80,800,500),
  ('kolkata','Maruti Dzire',22,400,250), ('kolkata','Toyota Innova Crysta',30,400,350),
  ('kolkata','Honda City',26,400,300), ('kolkata','Kia Carens',26,400,300),
  ('kolkata','Toyota Innova Hycross',38,500,400), ('kolkata','Toyota Fortuner',80,800,500),
  ('chennai','Maruti Dzire',20,400,400), ('chennai','Toyota Innova Crysta',32,500,500),
  ('chennai','Honda City',28,450,450), ('chennai','Kia Carens',28,450,450),
  ('chennai','Toyota Innova Hycross',40,600,500), ('chennai','Toyota Fortuner',80,800,650),
  ('ahmedabad','Maruti Dzire',20,450,250), ('ahmedabad','Toyota Innova Crysta',30,450,250),
  ('ahmedabad','Toyota Innova Hycross',35,500,350)
), city_matches as (
  select r.*, c.id as city_id
  from rate_rows r
  join public.cities c on lower(c.slug) in (r.city_key,
    case when r.city_key = 'bengaluru' then 'bangalore' else r.city_key end) and c.is_active
  join public.countries co on co.id = c.country_id and co.iso2 = 'IN' and co.is_active
), model_matches as (
  select cm.*, vc.id as category_id
  from city_matches cm
  join public.vehicle_categories vc on cm.vehicle_model = any(vc.models) and vc.is_active
  join public.city_vehicle_categories cv on cv.city_id = cm.city_id
    and cv.vehicle_category_id = vc.id and cv.is_available
)
insert into public.pricing_rules (
  vehicle_category_id, vehicle_model, trip_type, package_tier, origin_city_id,
  base_fare, included_hours, included_km, minimum_daily_km, extra_km_rate,
  extra_hour_rate, driver_allowance_per_day, night_halt_per_night,
  night_surcharge, airport_charge, tolls_charge, tax_rate_percent, currency_code,
  effective_from, effective_until, is_active, approval_status, internal_notes
)
select mm.category_id, mm.vehicle_model, 'outstation'::public.trip_type,
  'outstation'::public.package_tier, mm.city_id, 0, null, null, 300,
  mm.outstation_km, 0, mm.driver_allowance, mm.night_halt, 0, 0, 0, 5, 'INR',
  transaction_timestamp(), null, true, 'approved',
  'DC Cabs Pan India rate card DOCX 2026-11-30; one-way distance; minimum 300 km/day'
from model_matches mm;

-- The request includes night-halt values but leaves the night count to the
-- customer; the quote RPC receives that count explicitly. Garage-time local
-- charges, tolls, parking and permits are deliberately not guessed here.

-- Remove both pre-model-specific overloads. This makes an older application
-- fail closed during deploy instead of continuing to quote from legacy rates.
drop function if exists public.create_booking_quote_from_addresses(
  public.trip_type, public.package_tier, uuid, uuid, text, uuid, uuid, text,
  timestamptz, uuid, smallint, smallint, numeric, numeric
);

drop function if exists public.create_booking_quote_from_addresses(
  public.trip_type, public.package_tier, uuid, uuid, text, uuid, uuid, text,
  timestamptz, uuid, smallint, smallint, numeric, numeric, numeric, numeric
);

create or replace function public.create_booking_quote_from_addresses(
  p_trip_type public.trip_type,
  p_package_tier public.package_tier,
  p_origin_city_id uuid,
  p_origin_location_id uuid,
  p_origin_address text,
  p_destination_city_id uuid,
  p_destination_location_id uuid,
  p_destination_address text,
  p_pickup_at timestamptz,
  p_vehicle_category_id uuid,
  p_vehicle_model text,
  p_passenger_count smallint,
  p_trip_days smallint,
  p_route_distance_km numeric,
  p_route_estimated_duration_hours numeric,
  p_rental_distance_km numeric,
  p_rental_duration_hours numeric,
  p_night_halt_count smallint default 0
)
returns table (result_status text, quote_id uuid, pricing jsonb)
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_origin_address text := nullif(trim(p_origin_address), '');
  v_destination_address text := nullif(trim(p_destination_address), '');
  v_origin_kind public.location_kind;
  v_destination_kind public.location_kind;
  v_timezone text;
  v_effective_tier public.package_tier := p_package_tier;
  v_display_package text;
  v_rule_id uuid;
  v_rule public.pricing_rules%rowtype;
  v_resolution text;
  v_new_quote_id uuid;
  v_billable_distance numeric(9,2);
  v_distance_fare numeric(12,2) := 0;
  v_extra_km numeric(12,2) := 0;
  v_extra_hour numeric(12,2) := 0;
  v_driver_allowance numeric(12,2) := 0;
  v_night_halt numeric(12,2) := 0;
  v_subtotal numeric(12,2);
  v_tax numeric(12,2);
  v_total numeric(12,2);
  v_breakdown jsonb;
begin
  if p_trip_type is null or p_trip_type not in ('local', 'airport_transfer', 'outstation')
    or p_package_tier is null or p_origin_city_id is null or p_destination_city_id is null
    or v_origin_address is null or v_destination_address is null
    or length(v_origin_address) > 500 or length(v_destination_address) > 500
    or p_pickup_at is null or p_vehicle_category_id is null
    or nullif(trim(p_vehicle_model), '') is null
    or p_passenger_count is null or p_passenger_count < 1
    or p_trip_days is null or p_trip_days < 1
    or p_night_halt_count is null or p_night_halt_count < 0 or p_night_halt_count > 30
    or p_route_distance_km is null or p_route_distance_km <= 0
    or p_route_estimated_duration_hours is null or p_route_estimated_duration_hours <= 0
    or p_route_distance_km::text in ('NaN', 'Infinity', '-Infinity')
    or p_route_estimated_duration_hours::text in ('NaN', 'Infinity', '-Infinity')
    or (p_rental_distance_km is not null and p_rental_distance_km <> p_route_distance_km)
    or (p_rental_duration_hours is not null and p_rental_duration_hours <> p_route_estimated_duration_hours) then
    return query select 'INVALID_REQUEST'::text, null::uuid, null::jsonb;
    return;
  end if;
  if p_pickup_at <= clock_timestamp() then
    return query select 'INVALID_REQUEST'::text, null::uuid, null::jsonb;
    return;
  end if;
  if (p_trip_type = 'local' and p_package_tier not in ('4hr_40km','8hr_80km'))
    or (p_trip_type = 'airport_transfer' and p_package_tier <> 'airport_transfer')
    or (p_trip_type = 'outstation' and p_package_tier <> 'outstation')
    or (p_trip_type <> 'outstation' and p_night_halt_count <> 0) then
    return query select 'INVALID_REQUEST'::text, null::uuid, null::jsonb;
    return;
  end if;

  select c.timezone into v_timezone
  from public.cities c
  join public.countries co on co.id = c.country_id and co.is_active and co.iso2 = 'IN'
  where c.id = p_origin_city_id and c.is_active;
  if not found or not exists (
    select 1 from public.cities c
    join public.countries co on co.id = c.country_id and co.is_active and co.iso2 = 'IN'
    where c.id = p_destination_city_id and c.is_active
  ) then
    return query select 'INVALID_LOCATION'::text, null::uuid, null::jsonb;
    return;
  end if;
  if p_trip_type in ('local','airport_transfer') and p_destination_city_id <> p_origin_city_id then
    return query select 'ONLINE_PRICING_UNAVAILABLE'::text, null::uuid, null::jsonb;
    return;
  end if;
  if p_trip_type = 'outstation' and p_destination_city_id = p_origin_city_id then
    return query select 'INVALID_LOCATION'::text, null::uuid, null::jsonb;
    return;
  end if;

  if p_origin_location_id is not null then
    select l.kind, concat_ws(', ', l.name, l.address) into v_origin_kind, v_origin_address
    from public.locations l
    where l.id = p_origin_location_id and l.city_id = p_origin_city_id and l.is_active;
    if not found then return query select 'INVALID_LOCATION'::text, null::uuid, null::jsonb; return; end if;
  end if;
  if p_destination_location_id is not null then
    select l.kind, concat_ws(', ', l.name, l.address) into v_destination_kind, v_destination_address
    from public.locations l
    where l.id = p_destination_location_id and l.city_id = p_destination_city_id and l.is_active;
    if not found then return query select 'INVALID_LOCATION'::text, null::uuid, null::jsonb; return; end if;
  end if;
  if p_trip_type = 'airport_transfer'
    and v_origin_kind is distinct from 'airport'::public.location_kind
    and v_destination_kind is distinct from 'airport'::public.location_kind then
    return query select 'INVALID_LOCATION'::text, null::uuid, null::jsonb;
    return;
  end if;

  if not exists (
    select 1 from public.vehicle_categories c
    join public.city_vehicle_categories cv on cv.vehicle_category_id = c.id
    where c.id = p_vehicle_category_id and c.is_active
      and trim(p_vehicle_model) = any(c.models)
      and p_passenger_count <= c.passenger_capacity
      and cv.city_id = p_origin_city_id and cv.is_available
      and (cv.valid_from is null or cv.valid_from <= p_pickup_at)
      and (cv.valid_until is null or cv.valid_until > p_pickup_at)
  ) then
    return query select 'VEHICLE_UNAVAILABLE'::text, null::uuid, null::jsonb;
    return;
  end if;

  if p_trip_type = 'local' then
    if p_package_tier = '8hr_80km' or p_route_distance_km > 40
      or p_route_estimated_duration_hours > 4 then
      v_effective_tier := '8hr_80km';
    else
      v_effective_tier := '4hr_40km';
    end if;
    v_display_package := v_effective_tier::text;
  elsif p_trip_type = 'airport_transfer' then
    v_display_package := case when p_route_distance_km <= 40 then '4hr_40km' else '8hr_80km' end;
  else
    v_display_package := 'outstation';
  end if;

  select r.resolution_status, r.pricing_rule_id into v_resolution, v_rule_id
  from public.resolve_vehicle_model_pricing_rule(
    p_vehicle_category_id, trim(p_vehicle_model), p_trip_type, v_effective_tier,
    p_origin_city_id, p_pickup_at, p_route_distance_km
  ) r;
  if v_resolution is distinct from 'AVAILABLE' or v_rule_id is null then
    return query select 'ONLINE_PRICING_UNAVAILABLE'::text, null::uuid, null::jsonb;
    return;
  end if;
  select r.* into v_rule from public.pricing_rules r where r.id = v_rule_id;

  if p_trip_type in ('local','airport_transfer') then
    v_billable_distance := p_route_distance_km;
    v_extra_km := round(greatest(0, v_billable_distance - coalesce(v_rule.included_km,0)) * v_rule.extra_km_rate, 2);
    v_extra_hour := round(greatest(0, p_route_estimated_duration_hours - coalesce(v_rule.included_hours,0)) * v_rule.extra_hour_rate, 2);
  else
    v_billable_distance := greatest(p_route_distance_km, coalesce(v_rule.minimum_daily_km,0) * p_trip_days);
    v_distance_fare := round(v_billable_distance * v_rule.extra_km_rate, 2);
    v_driver_allowance := round(v_rule.driver_allowance_per_day * p_trip_days, 2);
    v_night_halt := round(v_rule.night_halt_per_night * p_night_halt_count, 2);
  end if;

  v_subtotal := round(coalesce(v_rule.base_fare,0) + v_distance_fare + v_extra_km
    + v_extra_hour + v_driver_allowance + v_night_halt, 2);
  v_tax := round(v_subtotal * v_rule.tax_rate_percent / 100, 2);
  v_total := v_subtotal + v_tax;
  v_breakdown := jsonb_build_object(
    'currency', v_rule.currency_code,
    'pricingRuleId', v_rule.id,
    'vehicleModel', trim(p_vehicle_model),
    'effectivePackageTier', v_display_package,
    'allowances', jsonb_build_object('includedKm', v_rule.included_km,
      'includedHours', v_rule.included_hours, 'minimumDailyKm', v_rule.minimum_daily_km,
      'nightHaltCount', p_night_halt_count),
    'components', jsonb_build_object('baseFare', case when p_trip_type = 'outstation' then null else v_rule.base_fare end,
      'distanceFare', v_distance_fare, 'extraDistance', v_extra_km,
      'extraDuration', v_extra_hour, 'driverAllowance', v_driver_allowance,
      'nightHalt', v_night_halt, 'subtotal', v_subtotal,
      'taxRatePercent', v_rule.tax_rate_percent, 'tax', v_tax, 'total', v_total),
    'inputs', jsonb_build_object('routeEstimateDistanceKm', p_route_distance_km,
      'routeEstimateDurationHours', p_route_estimated_duration_hours,
      'billableDistanceKm', v_billable_distance, 'tripDays', p_trip_days,
      'durationPurpose', 'server_route_estimate_for_selected_package'),
    'route', jsonb_build_object('distanceKm', p_route_distance_km,
      'estimatedDurationHours', p_route_estimated_duration_hours,
      'distanceProvenance', 'server_geocode_osrm',
      'durationProvenance', 'server_geocode_osrm_traffic_heuristic',
      'durationPurpose', 'estimated_drive_time_for_fare_package')
  );

  insert into public.quotes (
    vehicle_category_id, trip_type, package_tier, origin_city_id, origin_location_id,
    destination_city_id, destination_location_id, origin_address, destination_address,
    route_distance_km, route_estimated_duration_hours, route_metric_source,
    pickup_at, trip_days, passenger_count, pricing_rule_id, currency_code, subtotal,
    tax_amount, total_amount, pricing_snapshot
  ) values (
    p_vehicle_category_id, p_trip_type, v_effective_tier, p_origin_city_id, p_origin_location_id,
    p_destination_city_id, p_destination_location_id, v_origin_address, v_destination_address,
    p_route_distance_km, p_route_estimated_duration_hours, 'server_geocode_osrm_traffic_heuristic',
    p_pickup_at, p_trip_days, p_passenger_count, v_rule_id, v_rule.currency_code,
    v_subtotal, v_tax, v_total, v_breakdown
  ) returning id into v_new_quote_id;
  return query select 'CREATED'::text, v_new_quote_id, v_breakdown;
end
$$;

revoke all on function public.create_booking_quote_from_addresses(
  public.trip_type, public.package_tier, uuid, uuid, text, uuid, uuid, text,
  timestamptz, uuid, text, smallint, smallint, numeric, numeric, numeric, numeric, smallint
) from public, anon, authenticated;
grant execute on function public.create_booking_quote_from_addresses(
  public.trip_type, public.package_tier, uuid, uuid, text, uuid, uuid, text,
  timestamptz, uuid, text, smallint, smallint, numeric, numeric, numeric, numeric, smallint
) to service_role;

-- Model-specific approved rates may be used even when the broad category is
-- normally marked price_on_request. Checkout still requires the exact quote's
-- pricing rule to remain approved, active and in effect.
create or replace function public.claim_quote_for_checkout(p_quote_id uuid)
returns table (claim_status text, quote_id uuid)
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_quote public.quotes%rowtype;
  v_now timestamptz;
  v_model text;
begin
  select q.* into v_quote from public.quotes q where q.id = p_quote_id for update;
  if not found then return query select 'NOT_FOUND'::text, p_quote_id; return; end if;
  v_model := nullif(v_quote.pricing_snapshot->>'vehicleModel', '');
  if not exists (
    select 1 from public.vehicle_categories c
    join public.pricing_rules r on r.id = v_quote.pricing_rule_id
    where c.id = v_quote.vehicle_category_id and c.is_active
      and r.vehicle_category_id = v_quote.vehicle_category_id
      and r.approval_status = 'approved' and r.is_active
      and r.effective_from <= clock_timestamp()
      and (r.effective_until is null or clock_timestamp() < r.effective_until)
      and (
        (r.vehicle_model is null and c.pricing_type = 'fixed')
        or (r.vehicle_model = v_model and v_model = any(c.models))
      )
  ) then
    return query select 'NOT_BOOKABLE'::text, p_quote_id; return;
  end if;
  v_now := clock_timestamp();
  if v_quote.status = 'open' and v_quote.expires_at <= v_now then
    update public.quotes q set status = 'expired' where q.id = p_quote_id and q.status = 'open';
    return query select 'EXPIRED'::text, p_quote_id; return;
  end if;
  if v_quote.status <> 'open' then
    if v_quote.status = 'expired' then return query select 'EXPIRED'::text, p_quote_id;
    else return query select 'ALREADY_CLAIMED'::text, p_quote_id; end if;
    return;
  end if;
  update public.quotes q set status = 'claimed', claimed_at = v_now
  where q.id = p_quote_id and q.status = 'open' and q.expires_at > v_now;
  if found then return query select 'CLAIMED'::text, p_quote_id;
  else return query select 'EXPIRED'::text, p_quote_id; end if;
end
$$;

revoke all on function public.claim_quote_for_checkout(uuid) from public, anon, authenticated;
grant execute on function public.claim_quote_for_checkout(uuid) to service_role;

-- Existing quote rows and bookings retain their immutable snapshots. Future
-- price resolution is exclusively exact city/model and approval gated.
