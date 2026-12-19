-- Administrative catalog mutations are kept auditable. This migration is
-- repository-only until it is separately reviewed and applied to a project.
create table if not exists public.admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references auth.users(id) on delete set null,
  action text not null check (action in ('vehicle_category.created', 'vehicle_category.updated', 'vehicle_category.deactivated')),
  resource_id uuid not null,
  before_data jsonb check (before_data is null or jsonb_typeof(before_data) = 'object'),
  after_data jsonb check (after_data is null or jsonb_typeof(after_data) = 'object'),
  created_at timestamptz not null default now()
);

create index if not exists admin_audit_log_resource_created_idx
  on public.admin_audit_log (resource_id, created_at desc);

create index if not exists admin_audit_log_actor_created_idx
  on public.admin_audit_log (actor_user_id, created_at desc);

comment on table public.admin_audit_log is
  'Server-written audit trail for administrative vehicle-category changes.';

alter table public.admin_audit_log enable row level security;
revoke all on table public.admin_audit_log from public, anon, authenticated;
revoke all on table public.admin_audit_log from service_role;
grant select on table public.admin_audit_log to service_role;

create or replace function public.admin_manage_vehicle_category(
  p_actor_user_id uuid,
  p_action text,
  p_category_id uuid,
  p_code text default null,
  p_name text default null,
  p_passenger_capacity smallint default null,
  p_luggage_capacity smallint default null,
  p_models text[] default null,
  p_pricing_type text default null,
  p_display_order integer default null,
  p_is_active boolean default null,
  p_city_availability jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_before jsonb;
  v_after jsonb;
  v_id uuid;
  v_action text;
  v_city jsonb;
begin
  if p_actor_user_id is null or not exists (
    select 1 from public.admin_profiles profile
    where profile.user_id = p_actor_user_id
      and profile.role = 'admin'
      and profile.is_active
  ) then
    raise exception using errcode = '42501', message = 'Admin access required';
  end if;

  if p_action is null or p_action not in ('create', 'update', 'deactivate') then
    raise exception using errcode = '22023', message = 'Invalid category action';
  end if;

  if p_action = 'deactivate' then
    select to_jsonb(category) into v_before
    from public.vehicle_categories category
    where category.id = p_category_id
    for update;
    if not found then
      raise exception using errcode = 'P0002', message = 'Vehicle category not found';
    end if;
    v_before := v_before || jsonb_build_object(
      'cityAvailability', coalesce((
        select jsonb_agg(jsonb_build_object('cityId', city_category.city_id, 'isAvailable', city_category.is_available))
        from public.city_vehicle_categories city_category
        where city_category.vehicle_category_id = p_category_id
      ), '[]'::jsonb)
    );

    update public.vehicle_categories category
      set is_active = false, updated_at = now()
      where category.id = p_category_id
      returning to_jsonb(category) into v_after;

    update public.city_vehicle_categories city_category
      set is_available = false, updated_at = now()
      where city_category.vehicle_category_id = p_category_id
        and city_category.is_available;

    v_id := p_category_id;
    v_action := 'vehicle_category.deactivated';
  elsif p_action = 'create' then
    insert into public.vehicle_categories as category (
      code, name, passenger_capacity, luggage_capacity, models,
      pricing_type, display_order, is_active
    ) values (
      trim(p_code), trim(p_name), p_passenger_capacity, p_luggage_capacity,
      coalesce(p_models, '{}'::text[]), p_pricing_type, p_display_order, p_is_active
    ) returning category.id, to_jsonb(category)
      into v_id, v_after;
    v_before := null;
    v_action := 'vehicle_category.created';
  else
    select to_jsonb(category) into v_before
    from public.vehicle_categories category
    where category.id = p_category_id
    for update;
    if not found then
      raise exception using errcode = 'P0002', message = 'Vehicle category not found';
    end if;
    v_before := v_before || jsonb_build_object(
      'cityAvailability', coalesce((
        select jsonb_agg(jsonb_build_object('cityId', city_category.city_id, 'isAvailable', city_category.is_available))
        from public.city_vehicle_categories city_category
        where city_category.vehicle_category_id = p_category_id
      ), '[]'::jsonb)
    );

    update public.vehicle_categories category
      set code = trim(p_code),
          name = trim(p_name),
          passenger_capacity = p_passenger_capacity,
          luggage_capacity = p_luggage_capacity,
          models = coalesce(p_models, '{}'::text[]),
          pricing_type = p_pricing_type,
          display_order = p_display_order,
          is_active = p_is_active,
          updated_at = now()
      where category.id = p_category_id
      returning to_jsonb(category) into v_after;
    v_id := p_category_id;
    v_action := 'vehicle_category.updated';
  end if;

  if p_city_availability is not null then
    if jsonb_typeof(p_city_availability) <> 'array' then
      raise exception using errcode = '22023', message = 'City availability must be an array';
    end if;
    for v_city in select value from jsonb_array_elements(p_city_availability)
    loop
      if not (v_city ? 'cityId') or not (v_city ? 'isAvailable') then
        raise exception using errcode = '22023', message = 'Invalid city availability entry';
      end if;
      insert into public.city_vehicle_categories (city_id, vehicle_category_id, is_available)
      values ((v_city->>'cityId')::uuid, v_id, (v_city->>'isAvailable')::boolean)
      on conflict (city_id, vehicle_category_id) do update
        set is_available = excluded.is_available, updated_at = now();
    end loop;
  end if;

  v_after := v_after || jsonb_build_object(
    'cityAvailability', coalesce((
      select jsonb_agg(jsonb_build_object('cityId', city_category.city_id, 'isAvailable', city_category.is_available))
      from public.city_vehicle_categories city_category
      where city_category.vehicle_category_id = v_id
    ), '[]'::jsonb)
  );

  insert into public.admin_audit_log (actor_user_id, action, resource_id, before_data, after_data)
  values (p_actor_user_id, v_action, v_id, v_before, v_after);

  return v_after;
end
$$;

revoke all on function public.admin_manage_vehicle_category(
  uuid, text, uuid, text, text, smallint, smallint, text[], text, integer, boolean, jsonb
) from public, anon, authenticated;
grant execute on function public.admin_manage_vehicle_category(
  uuid, text, uuid, text, text, smallint, smallint, text[], text, integer, boolean, jsonb
) to service_role;
