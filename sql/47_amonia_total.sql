-- ============================================================
-- 47. AMÔNIA TOTAL (o número que o kit mostra)
-- Rode no SQL Editor do Supabase (depois do 01 a 46). Pode rodar de novo sem estragar nada.
-- O kit de água mede a amônia TOTAL. O app calcula a parte tóxica (NH3) pelo pH e pela temperatura
-- (Emerson et al., 1975) e guarda as duas: amonia_total_mgl = o que o kit mostrou; amonia_mgl = tóxica.
-- Medições antigas continuam como estão (só a tóxica).
-- ============================================================

alter table qualidade_agua add column if not exists amonia_total_mgl numeric(6,3)
  check (amonia_total_mgl is null or amonia_total_mgl between 0 and 50);

-- uma medição pode ter só a amônia total (sem pH/temperatura não dá para calcular a tóxica)
alter table qualidade_agua drop constraint if exists qualidade_agua_alguma_medida;
alter table qualidade_agua add constraint qualidade_agua_alguma_medida
  check (coalesce(oxigenio_mgl, temperatura_c, ph, amonia_mgl, amonia_total_mgl) is not null);
