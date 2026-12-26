# Checklist: vitest-speed

Ver `../../METODOLOGIA.md` para el detalle de cada fase.

## Fase 1: Diseñar
- [x] 3 a 5 prompts que deben activarla, y 2 o 3 que no (6 positivos y 8 negativos en `evals/`)
- [x] `description`: qué hace y cuándo usarla, en menos de 1024 caracteres
- [x] Cuerpo de menos de 500 líneas; el detalle está en `references/` (SKILL.md: menos de 5 KB)
- [ ] **Puerta 1:** `node scripts/check-skill.mjs vitest-speed` sin errores (corrido el 2026-11-27; falta revisión del usuario)

## Fase 2: Probar en local
- [ ] Probada a mano con `claude --plugin-dir ./plugins/vitest-speed`
- [x] Casos `trigger-*`, `negative-*` y `q*` escritos; fixtures corridos con Vitest 4.1.12 en una carpeta temporal
- [x] **Puerta 2:** `claude plugin eval ./plugins/vitest-speed` pasa, con delta positivo (2026-12-26, Sonnet, 0.2.0: 1,00 con la skill y 0,89 sin ella; `q4` y `q5` sin ganancia)

## Fase 3: Publicar en el marketplace
- [x] `version` subida y `CHANGELOG.md` actualizado (0.2.0, 2026-12-26)
- [ ] `claude plugin validate ./plugins/vitest-speed --strict` y `claude plugin validate . --strict`
- [ ] Push hecho
- [ ] **Puerta 3:** instalada desde GitHub en una sesión limpia y se activa

## Fase 4: Otros agentes
- [ ] **Puerta 4:** `npx skills add ... --skill vitest-speed` probado en un agente más; README actualizado

## Fase 5: Canales de Anthropic (opcional)
- [ ] `node scripts/check-skill.mjs vitest-speed --portable` sin errores
- [ ] claude.ai / API / directorio: pendiente. Para el directorio hace falta añadirla a `PLUGINS` en `scripts/build-directory.mjs` y un `icon.png` (no hay)

## Fase 6: Seguridad (por release)
- [x] `scripts/` revisados el 2026-11-27: sin red; `bench-cell.mjs` ejecuta el comando que se le da y lee la lista de procesos; `timer-audit.mjs` escribe y borra una carpeta temporal dentro del proyecto; sin secretos
- [x] `allowed-tools` no se usa (mínimo)
- [ ] **Puerta 6:** marcado para la versión 0.1.0 cuando el usuario la apruebe
