-- LOCAL TEST ONLY. Run against a disposable local Supabase database after all
-- repository migrations and the approved Mumbai pricing rules are installed.
-- Quote rows created here are rolled back; never run this against production.
begin;

do $$
declare
  v_city_id uuid;
  v_vehicle_id uuid;
  v_pickup_at timestamptz := now() + interval '2 days';
  v_case record;
  v_status text;
  v_pricing jsonb;
  v_baseline jsonb;
  v_expected_base numeric;
  v_expected_extra numeric;
  v_quotes_before bigint;
  v_quotes_after bigint;
begin
  select id into v_city_id from public.cities where slug = 'mumbai' and is_active;
  if v_city_id is null then raise exception 'LOCAL TEST ONLY: active Mumbai fixture is required'; end if;

  for v_case in
    select * from (values
      ('SEDAN', 'Maruti Dzire', 1449::numeric, 2499::numeric, 15::numeric),
      ('SUV', 'Maruti Ertiga', 2199::numeric, 3249::numeric, 17::numeric),
      ('SUV_PREMIUM', 'Toyota Innova Crysta', 2599::numeric, 3499::numeric, 21::numeric)
    ) as rates(category_code, vehicle_model, four_hour_base, eight_hour_base, extra_km_rate)
  loop
    select id into v_vehicle_id
    from public.vehicle_categories
    where code = v_case.category_code and is_active and pricing_type = 'fixed';
    if v_vehicle_id is null then
      raise exception 'LOCAL TEST ONLY: active fixed category % is required', v_case.category_code;
    end if;

    -- A short route remains on 4h/40km. The hidden garage charge is folded
    -- into baseFare; display ETA is retained as route metadata only.
    select q.result_status, q.pricing into v_status, v_baseline
    from public.create_booking_quote_from_addresses(
      'local', '4hr_40km', v_city_id, null, 'LOCAL TEST ONLY origin',
      v_city_id, null, 'LOCAL TEST ONLY destination', v_pickup_at,
      v_vehicle_id, v_case.vehicle_model, 1::smallint, 1::smallint,
      12.4, 0.4, 12.4, null
    ) q;
    v_expected_base := v_case.four_hour_base + 18 * v_case.extra_km_rate;
    if v_status <> 'CREATED'
      or v_baseline #>> '{effectivePackageTier}' <> '4hr_40km'
      or (v_baseline #>> '{components,baseFare}')::numeric <> v_expected_base
      or (v_baseline #>> '{components,extraDistance}')::numeric <> 0
      or (v_baseline #>> '{components,extraDuration}')::numeric <> 0 then
      raise exception 'LOCAL TEST ONLY: % 4h package/garage base failed: %', v_case.category_code, v_baseline;
    end if;

    -- Small route overrun keeps the selected 4h package and charges only
    -- customer-route distance beyond 40 km. Route ETA never creates hours.
    select q.result_status, q.pricing into v_status, v_pricing
    from public.create_booking_quote_from_addresses(
      'local', '4hr_40km', v_city_id, null, 'LOCAL TEST ONLY origin',
      v_city_id, null, 'LOCAL TEST ONLY destination', v_pickup_at,
      v_vehicle_id, v_case.vehicle_model, 1::smallint, 1::smallint,
      45, 9.5, 45, null
    ) q;
    v_expected_extra := 5 * v_case.extra_km_rate;
    if v_status <> 'CREATED'
      or v_pricing #>> '{effectivePackageTier}' <> '4hr_40km'
      or (v_pricing #>> '{components,extraDistance}')::numeric <> v_expected_extra
      or (v_pricing #>> '{components,extraDuration}')::numeric <> 0 then
      raise exception 'LOCAL TEST ONLY: % small overrun calculation failed: %', v_case.category_code, v_pricing;
    end if;

    -- Escalate only once garage-inclusive distance exceeds 80 km.
    select q.result_status, q.pricing into v_status, v_pricing
    from public.create_booking_quote_from_addresses(
      'local', '4hr_40km', v_city_id, null, 'LOCAL TEST ONLY origin',
      v_city_id, null, 'LOCAL TEST ONLY destination', v_pickup_at,
      v_vehicle_id, v_case.vehicle_model, 1::smallint, 1::smallint,
      63, 1, 63, null
    ) q;
    v_expected_base := v_case.eight_hour_base + 18 * v_case.extra_km_rate;
    if v_status <> 'CREATED'
      or v_pricing #>> '{effectivePackageTier}' <> '8hr_80km'
      or (v_pricing #>> '{components,baseFare}')::numeric <> v_expected_base
      or (v_pricing #>> '{components,extraDistance}')::numeric <> 0 then
      raise exception 'LOCAL TEST ONLY: % 8h escalation failed: %', v_case.category_code, v_pricing;
    end if;

    -- Extra kilometres are charged only beyond 80 customer-route kilometres.
    select q.result_status, q.pricing into v_status, v_pricing
    from public.create_booking_quote_from_addresses(
      'local', '4hr_40km', v_city_id, null, 'LOCAL TEST ONLY origin',
      v_city_id, null, 'LOCAL TEST ONLY destination', v_pickup_at,
      v_vehicle_id, v_case.vehicle_model, 1::smallint, 1::smallint,
      90, 1, 90, null
    ) q;
    if v_status <> 'CREATED'
      or v_pricing #>> '{effectivePackageTier}' <> '8hr_80km'
      or (v_pricing #>> '{components,baseFare}')::numeric <> v_expected_base
      or (v_pricing #>> '{components,extraDistance}')::numeric <> 10 * v_case.extra_km_rate then
      raise exception 'LOCAL TEST ONLY: % 8h extra-kilometre calculation failed: %', v_case.category_code, v_pricing;
    end if;

    -- Changing only route ETA does not alter a local fare.
    select q.result_status, q.pricing into v_status, v_pricing
    from public.create_booking_quote_from_addresses(
      'local', '4hr_40km', v_city_id, null, 'LOCAL TEST ONLY origin',
      v_city_id, null, 'LOCAL TEST ONLY destination', v_pickup_at,
      v_vehicle_id, v_case.vehicle_model, 1::smallint, 1::smallint,
      12.4, 6.5, 12.4, null
    ) q;
    if v_status <> 'CREATED'
      or (v_pricing #>> '{components,total}')::numeric <> (v_baseline #>> '{components,total}')::numeric
      or (v_pricing #>> '{route,estimatedDurationHours}')::numeric <> 6.5 then
      raise exception 'LOCAL TEST ONLY: route ETA changed % local fare', v_case.category_code;
    end if;

    -- A pickup-only 8h/80km request collects only the hidden garage charge.
    select q.result_status, q.pricing into v_status, v_pricing
    from public.create_booking_quote_from_addresses(
      'local', '8hr_80km', v_city_id, null, 'LOCAL TEST ONLY pickup',
      null, null, null, v_pickup_at,
      v_vehicle_id, v_case.vehicle_model, 1::smallint, 1::smallint,
      null, null, null, null
    ) q;
    if v_status <> 'CREATED'
      or v_pricing #>> '{chargeScope}' <> 'garage_distance_charge_only'
      or (v_pricing #>> '{components,baseFare}')::numeric <> 18 * v_case.extra_km_rate
      or (v_pricing #>> '{components,total}')::numeric >= v_case.eight_hour_base then
      raise exception 'LOCAL TEST ONLY: % pickup-only garage charge failed: %', v_case.category_code, v_pricing;
    end if;
  end loop;

  -- Missing active pricing must not leave a quote row behind.
  select count(*) into v_quotes_before from public.quotes;
  select q.result_status into v_status
  from public.create_booking_quote_from_addresses(
    'local', '4hr_40km', v_city_id, null, 'LOCAL TEST ONLY origin',
    v_city_id, null, 'LOCAL TEST ONLY destination', v_pickup_at,
    'ffffffff-ffff-4fff-8fff-ffffffffffff'::uuid, 'LOCAL TEST ONLY unknown model',
    1::smallint, 1::smallint, 12.4, 0.4, 12.4, null
  ) q;
  select count(*) into v_quotes_after from public.quotes;
  if v_status not in ('VEHICLE_UNAVAILABLE', 'ONLINE_PRICING_UNAVAILABLE')
    or v_quotes_after <> v_quotes_before then
    raise exception 'LOCAL TEST ONLY: unavailable quote inserted a quote row';
  end if;
end
$$;

rollback;
