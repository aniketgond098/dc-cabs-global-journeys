-- Garage-to-garage pricing: add the approved fixed 18 km garage charge to the
-- base fare for local, airport and outstation quotes without exposing the km
-- addition as a separate customer-visible fare line. The pickup-only local 8h
-- request creates this initial garage charge only; its package fare is deferred.
-- No live database is modified by adding this migration file.

-- Remove the obsolete local-pricing RPC signature. Keeping both overloads
-- makes PostgREST function resolution ambiguous for older clients.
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
  v_pickup_only_local_eight_hour boolean :=
    p_trip_type = 'local' and p_package_tier = '8hr_80km';
  v_origin_address text := nullif(trim(p_origin_address), '');
  v_destination_address text := nullif(trim(p_destination_address), '');
  v_origin_kind public.location_kind;
  v_destination_kind public.location_kind;
  v_effective_tier public.package_tier := p_package_tier;
  v_display_package text;
  v_rule_id uuid;
  v_rule public.pricing_rules%rowtype;
  v_resolution text;
  v_new_quote_id uuid;
  v_billable_distance numeric(9,2);
  v_base_fare numeric(12,2) := 0;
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
    or (p_trip_type <> 'outstation' and not v_pickup_only_local_eight_hour
      and p_destination_city_id is null)
    or v_origin_address is null
    or (not v_pickup_only_local_eight_hour and v_destination_address is null)
    or length(v_origin_address) > 500
    or (v_destination_address is not null and length(v_destination_address) > 500)
    or p_pickup_at is null or p_vehicle_category_id is null
    or nullif(trim(p_vehicle_model), '') is null
    or p_passenger_count is null or p_passenger_count < 1
    or p_trip_days is null or p_trip_days < 1
    or p_night_halt_count is null or p_night_halt_count < 0 or p_night_halt_count > 30
    or (v_pickup_only_local_eight_hour and (
      p_destination_city_id is not null or p_destination_location_id is not null
      or v_destination_address is not null or p_route_distance_km is not null
      or p_route_estimated_duration_hours is not null or p_rental_distance_km is not null
      or p_rental_duration_hours is not null))
    or (not v_pickup_only_local_eight_hour and (
      p_route_distance_km is null or p_route_distance_km <= 0
      or p_route_estimated_duration_hours is null or p_route_estimated_duration_hours <= 0))
    or (p_route_distance_km is not null and p_route_distance_km::text in ('NaN', 'Infinity', '-Infinity'))
    or (p_route_estimated_duration_hours is not null
      and p_route_estimated_duration_hours::text in ('NaN', 'Infinity', '-Infinity'))
    or (p_rental_distance_km is not null and (
      p_rental_distance_km <> p_route_distance_km
      or p_rental_distance_km::text in ('NaN', 'Infinity', '-Infinity')))
    or (p_rental_duration_hours is not null and (
      p_rental_duration_hours <> p_route_estimated_duration_hours
      or p_rental_duration_hours::text in ('NaN', 'Infinity', '-Infinity'))) then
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

  if not exists (
    select 1 from public.cities c
    join public.countries co on co.id = c.country_id and co.is_active and co.iso2 = 'IN'
    where c.id = p_origin_city_id and c.is_active
  ) then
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
    if not found then
      return query select 'INVALID_LOCATION'::text, null::uuid, null::jsonb;
      return;
    end if;
  end if;
  if p_destination_location_id is not null then
    select l.kind, concat_ws(', ', l.name, l.address) into v_destination_kind, v_destination_address
    from public.locations l
    where l.id = p_destination_location_id and l.city_id = p_destination_city_id and l.is_active;
    if not found then
      return query select 'INVALID_LOCATION'::text, null::uuid, null::jsonb;
      return;
    end if;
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
    if v_pickup_only_local_eight_hour then
      v_effective_tier := '8hr_80km';
    elsif p_package_tier = '8hr_80km'
      or p_route_distance_km + 18 > 80 then
      v_effective_tier := '8hr_80km';
    else
      v_effective_tier := '4hr_40km';
    end if;
    v_display_package := v_effective_tier::text;
  elsif p_trip_type = 'airport_transfer' then
    v_display_package := case when p_route_distance_km + 18 <= 40 then '4hr_40km' else '8hr_80km' end;
  else
    v_display_package := 'outstation';
  end if;

  select r.resolution_status, r.pricing_rule_id into v_resolution, v_rule_id
  from public.resolve_vehicle_model_pricing_rule(
    p_vehicle_category_id, trim(p_vehicle_model), p_trip_type, v_effective_tier,
    p_origin_city_id, p_pickup_at,
    case when v_pickup_only_local_eight_hour then 18 else p_route_distance_km + 18 end
  ) r;
  if v_resolution is distinct from 'AVAILABLE' or v_rule_id is null then
    return query select 'ONLINE_PRICING_UNAVAILABLE'::text, null::uuid, null::jsonb;
    return;
  end if;
  select r.* into v_rule from public.pricing_rules r where r.id = v_rule_id;

  if v_pickup_only_local_eight_hour then
    v_billable_distance := 18;
    v_base_fare := round(v_billable_distance * v_rule.extra_km_rate, 2);
  elsif p_trip_type = 'local' then
    v_billable_distance := p_route_distance_km + 18;
    v_base_fare := round(coalesce(v_rule.base_fare,0) + 18 * v_rule.extra_km_rate, 2);
    v_extra_km := round(greatest(0, p_route_distance_km - coalesce(v_rule.included_km,0)) * v_rule.extra_km_rate, 2);
    -- Route ETA is informational; this request does not collect contracted overtime.
    v_extra_hour := 0;
  elsif p_trip_type = 'airport_transfer' then
    v_billable_distance := p_route_distance_km + 18;
    v_base_fare := round(coalesce(v_rule.base_fare,0) + 18 * v_rule.extra_km_rate, 2);
    v_extra_km := round(greatest(0, p_route_distance_km - coalesce(v_rule.included_km,0)) * v_rule.extra_km_rate, 2);
    v_extra_hour := round(greatest(0, p_route_estimated_duration_hours - coalesce(v_rule.included_hours,0)) * v_rule.extra_hour_rate, 2);
  else
    v_billable_distance := greatest(p_route_distance_km + 18, coalesce(v_rule.minimum_daily_km,0) * p_trip_days);
    v_base_fare := round(coalesce(v_rule.base_fare,0) + 18 * v_rule.extra_km_rate, 2);
    v_distance_fare := round(greatest(p_route_distance_km, coalesce(v_rule.minimum_daily_km,0) * p_trip_days) * v_rule.extra_km_rate, 2);
    v_driver_allowance := round(v_rule.driver_allowance_per_day * p_trip_days, 2);
    v_night_halt := round(v_rule.night_halt_per_night * p_night_halt_count, 2);
  end if;

  v_subtotal := round(v_base_fare + v_distance_fare + v_extra_km
    + v_extra_hour + v_driver_allowance + v_night_halt, 2);
  v_tax := round(v_subtotal * v_rule.tax_rate_percent / 100, 2);
  v_total := v_subtotal + v_tax;
  v_breakdown := jsonb_build_object(
    'currency', v_rule.currency_code,
    'pricingRuleId', v_rule.id,
    'vehicleModel', trim(p_vehicle_model),
    'effectivePackageTier', v_display_package,
    'chargeScope', case when v_pickup_only_local_eight_hour
      then 'garage_distance_charge_only' else 'full_configured_quote' end,
    'allowances', jsonb_build_object('includedKm', v_rule.included_km,
      'includedHours', v_rule.included_hours, 'minimumDailyKm', v_rule.minimum_daily_km,
      'nightHaltCount', p_night_halt_count),
    'components', jsonb_build_object(
      'baseFare', v_base_fare,
      'distanceFare', v_distance_fare, 'extraDistance', v_extra_km,
      'extraDuration', v_extra_hour, 'driverAllowance', v_driver_allowance,
      'nightHalt', v_night_halt, 'subtotal', v_subtotal,
      'taxRatePercent', v_rule.tax_rate_percent, 'tax', v_tax, 'total', v_total),
    'inputs', jsonb_build_object(
      'routeEstimateDistanceKm', p_route_distance_km,
      'routeEstimateDurationHours', p_route_estimated_duration_hours,
      'tripDays', p_trip_days,
      'durationPurpose', 'display_estimate_only'),
    'route', jsonb_build_object('distanceKm', p_route_distance_km,
      'estimatedDurationHours', p_route_estimated_duration_hours,
      'distanceProvenance', case when p_route_distance_km is null then null else 'server_geocode_osrm' end,
      'durationProvenance', case when p_route_estimated_duration_hours is null then null else 'server_geocode_osrm_traffic_heuristic' end,
      'durationPurpose', 'display_estimate_only')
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
    p_route_distance_km, p_route_estimated_duration_hours,
    case when p_route_distance_km is null then null else 'server_geocode_osrm' end,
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
