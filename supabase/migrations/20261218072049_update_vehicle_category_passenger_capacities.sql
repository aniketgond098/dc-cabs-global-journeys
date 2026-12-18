-- passenger_capacity is the number of customer seats; the driver seat is
-- separate. These transitions preserve the existing total-seat figures while
-- excluding the single driver seat from customer passenger validation.
-- No prices, category availability, or vehicle assignments are changed.

do $$
declare
  v_category_count integer;
begin
  with expected(code, old_capacity, passenger_capacity) as (values
    ('SEDAN', 4, 3),
    ('SUV', 6, 5),
    ('SUV_PREMIUM', 7, 6),
    ('MUMBAI_HYCROSS_INVICTO', 7, 6),
    ('MUMBAI_EXCLUSIVE_SUV', 7, 6),
    ('MUMBAI_PREMIUM_SEDAN', 4, 3),
    ('MUMBAI_LUXURY_SEDAN', 4, 3),
    ('MUMBAI_LUXURY_VAN', 7, 6),
    ('MUMBAI_GROUP_COACH', 45, 44)
  )
  select count(*) into v_category_count
  from expected e
  join public.vehicle_categories c on c.code = e.code
  where c.passenger_capacity in (e.old_capacity, e.passenger_capacity);

  if v_category_count <> 9 then
    raise exception
      'Expected exactly nine vehicle categories with known capacities; found %',
      v_category_count;
  end if;

  with expected(code, old_capacity, passenger_capacity) as (values
    ('SEDAN', 4, 3),
    ('SUV', 6, 5),
    ('SUV_PREMIUM', 7, 6),
    ('MUMBAI_HYCROSS_INVICTO', 7, 6),
    ('MUMBAI_EXCLUSIVE_SUV', 7, 6),
    ('MUMBAI_PREMIUM_SEDAN', 4, 3),
    ('MUMBAI_LUXURY_SEDAN', 4, 3),
    ('MUMBAI_LUXURY_VAN', 7, 6),
    ('MUMBAI_GROUP_COACH', 45, 44)
  )
  update public.vehicle_categories c
  set passenger_capacity = e.passenger_capacity,
      updated_at = now()
  from expected e
  where c.code = e.code
    and c.passenger_capacity = e.old_capacity;
end
$$;
