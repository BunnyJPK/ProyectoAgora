-- Mantiene una sola entrada por persona y hace seguros los reintentos tras un corte de red.
-- Reutiliza los índices únicos existentes, aunque tengan otros nombres.
do $$
declare
  columna text;
begin
  foreach columna in array array['asistente_id', 'operacion_id'] loop
    if not exists (
      select 1 from pg_index i
      join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
      where i.indrelid = 'public.checkins'::regclass and a.attname = columna
        and i.indisunique and i.indisvalid and i.indimmediate and i.indnkeyatts = 1
        and i.indpred is null and i.indexprs is null
    ) then
      execute format('create unique index %I on public.checkins (%I)', 'agora_checkins_unico_' || columna, columna);
    end if;
  end loop;
end $$;
