create table if not exists meal_logs (
  owner text not null,
  day date not null,
  meal_id text not null,
  checked_items jsonb not null default '[]'::jsonb,
  starch_choice text,
  note text not null default '',
  updated_at timestamptz not null default now(),
  primary key (owner, day, meal_id)
);

create index if not exists meal_logs_owner_day_idx on meal_logs (owner, day);
