update meal_logs as older
set owner = 'shared:tracker'
where older.owner <> 'shared:tracker'
  and not exists (
    select 1
    from meal_logs as current
    where current.owner = 'shared:tracker'
      and current.day = older.day
      and current.meal_id = older.meal_id
  );

delete from meal_logs
where owner <> 'shared:tracker';

update day_validations as older
set owner = 'shared:tracker'
where older.owner <> 'shared:tracker'
  and not exists (
    select 1
    from day_validations as current
    where current.owner = 'shared:tracker'
      and current.day = older.day
  );

delete from day_validations
where owner <> 'shared:tracker';
