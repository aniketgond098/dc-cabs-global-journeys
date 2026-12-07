-- Local pricing clarification: continue the selected 4h/40km package with
-- approved extra-hour/km rates until either 8h or 80km is exceeded. Only then
-- resolve to the 8h/80km package and charge extras beyond those allowances.
-- Outstation destination places are arbitrary India addresses, independently
-- checked by the server route resolver; no catalog city id is required.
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
    or p_package_tier is null or p_origin_city_id is null
    or (p_trip_type <> 'outstation' and p_destination_city_id is null)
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
  if not found then
    return query select 'INVALID_LOCATION'::text, null::uuid, null::jsonb;
    return;
  end if;
  if p_destination_city_id is not null and not exists (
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
    if p_package_tier = '8hr_80km' or p_route_distance_km > 80
      or p_route_estimated_duration_hours > 8 then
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
