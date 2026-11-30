-- The authoritative Pan India Car Rates DC Cabs Web.docx has no Delhi
-- Toyota Fortuner row. Earlier imported rows for that city/model must not be
-- offered as customer prices. Preserve history and existing quote snapshots.
do $$
declare
  v_city_id uuid;
  v_target_count integer;
begin
  select c.id into v_city_id
  from public.cities c
  join public.countries co on co.id = c.country_id
  where lower(c.slug) = 'delhi'
    and co.iso2 = 'IN'
    and c.is_active
    and co.is_active;

  if v_city_id is null then
    raise exception 'Active Delhi city was not found; refusing to alter pricing rules';
  end if;

  select count(*) into v_target_count
  from public.pricing_rules r
  where r.origin_city_id = v_city_id
    and r.vehicle_model = 'Toyota Fortuner'
    and r.approval_status = 'approved'
    and r.is_active
    and r.internal_notes like 'DC Cabs Pan India rate card DOCX 2026-11-30;%';

  if v_target_count <> 3 then
    raise exception 'Expected exactly 3 active imported Delhi Toyota Fortuner rules, found %; refusing to alter pricing rules', v_target_count;
  end if;

  update public.pricing_rules r
  set is_active = false,
      approval_status = 'rejected',
      updated_at = now()
  where r.origin_city_id = v_city_id
    and r.vehicle_model = 'Toyota Fortuner'
    and r.approval_status = 'approved'
    and r.is_active
    and r.internal_notes like 'DC Cabs Pan India rate card DOCX 2026-11-30;%';

  if not found then
    raise exception 'Delhi Toyota Fortuner rules changed during migration';
  end if;
end
$$;

-- Model availability is city-specific even when a category contains several
-- models. This override is intentionally independent of price-on-request
-- classification and is read only by the trusted server catalog API.
create table if not exists public.city_vehicle_model_availability (
  city_id uuid not null references public.cities(id) on delete cascade,
  vehicle_category_id uuid not null references public.vehicle_categories(id) on delete cascade,
  vehicle_model text not null check (length(trim(vehicle_model)) between 1 and 120),
  is_available boolean not null,
  source_note text not null,
  updated_at timestamptz not null default now(),
  primary key (city_id, vehicle_category_id, vehicle_model)
);

comment on table public.city_vehicle_model_availability is
  'City-level model availability overrides consumed by the server catalog API; not exposed to browser database clients.';

alter table public.city_vehicle_model_availability enable row level security;
revoke all on table public.city_vehicle_model_availability from public, anon, authenticated;
grant select on table public.city_vehicle_model_availability to service_role;

do $$
declare
  v_city_id uuid;
  v_category_id uuid;
  v_city_count integer;
  v_category_count integer;
begin
  select count(*), (array_agg(c.id))[1]
    into v_city_count, v_city_id
  from public.cities c
  join public.countries co on co.id = c.country_id
  where lower(c.slug) = 'delhi' and co.iso2 = 'IN'
    and c.is_active and co.is_active;

  select count(*), (array_agg(vc.id))[1]
    into v_category_count, v_category_id
  from public.vehicle_categories vc
  where vc.is_active and 'Toyota Fortuner' = any(vc.models);

  if v_city_count <> 1 or v_category_count <> 1 then
    raise exception 'Expected one active Delhi city and one active Toyota Fortuner category; got cities %, categories %', v_city_count, v_category_count;
  end if;

  insert into public.city_vehicle_model_availability (
    city_id, vehicle_category_id, vehicle_model, is_available, source_note, updated_at
  ) values (
    v_city_id,
    v_category_id,
    'Toyota Fortuner',
    false,
    'The supplied Pan India Car Rates DC Cabs Web.docx does not list Toyota Fortuner for Delhi; customer-confirmed unavailable.',
    now()
  )
  on conflict (city_id, vehicle_category_id, vehicle_model) do update
  set is_available = false,
      source_note = excluded.source_note,
      updated_at = excluded.updated_at;
end
$$;
