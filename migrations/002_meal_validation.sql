alter table meal_logs add column if not exists extras jsonb not null default '[]'::jsonb;
alter table meal_logs add column if not exists validated_items jsonb not null default '[]'::jsonb;
alter table meal_logs add column if not exists validated_starch text;
alter table meal_logs add column if not exists validated_extras jsonb not null default '[]'::jsonb;
alter table meal_logs add column if not exists meal_validated boolean not null default false;

create table if not exists day_validations (
  owner text not null,
  day date not null,
  total_kcal integer not null,
  validated_at timestamptz not null default now(),
  primary key (owner, day)
);
