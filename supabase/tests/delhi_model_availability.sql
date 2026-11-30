-- LOCAL TEST ONLY. Run after the model availability migration on a disposable
-- local Supabase database. This file performs assertions only.
do $$
declare
  v_city_id uuid;
  v_category_id uuid;
begin
  select c.id into v_city_id
  from public.cities c
  join public.countries co on co.id = c.country_id
  where c.slug = 'delhi' and co.iso2 = 'IN' and c.is_active and co.is_active;

  select vc.id into v_category_id
  from public.vehicle_categories vc
  where vc.is_active and 'Toyota Fortuner' = any(vc.models);

  if not exists (
    select 1 from public.city_vehicle_model_availability a
    where a.city_id = v_city_id
      and a.vehicle_category_id = v_category_id
      and a.vehicle_model = 'Toyota Fortuner'
      and not a.is_available
  ) then
    raise exception 'LOCAL TEST ONLY: Delhi Toyota Fortuner must be unavailable';
  end if;

  if exists (
    select 1 from public.pricing_rules r
    where r.origin_city_id = v_city_id
      and r.vehicle_model = 'Toyota Fortuner'
      and r.is_active and r.approval_status = 'approved'
  ) then
    raise exception 'LOCAL TEST ONLY: unsupported active Delhi Fortuner pricing remains';
  end if;

  if has_table_privilege('anon', 'public.city_vehicle_model_availability', 'select')
    or has_table_privilege('authenticated', 'public.city_vehicle_model_availability', 'select')
    or not has_table_privilege('service_role', 'public.city_vehicle_model_availability', 'select') then
    raise exception 'LOCAL TEST ONLY: city model availability grants are not restricted to service_role';
  end if;
end
$$;
