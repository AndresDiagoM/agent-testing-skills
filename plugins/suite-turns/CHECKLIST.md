# Checklist: suite-turns

Ver `../../METODOLOGIA.md` para el detalle de cada fase.

## Fase 1: Diseñar
- [x] 3 a 5 prompts que deben activarla, y 2 o 3 que no (4 positivos y 5 negativos en `evals/`)
- [x] `description`: qué hace y cuándo usarla, en menos de 1024 caracteres
- [x] Cuerpo de menos de 500 líneas; el detalle está en `references/`
- [x] **Puerta 1:** `node scripts/check-skill.mjs suite-turns` sin errores (2026-12-28)

## Fase 2: Probar en local
- [x] Probada con `claude -p --plugin-dir ./plugins/suite-turns` fuera de la carpeta de usuario: el hook paró `npm test` y el agente lo corrió en su turno (2026-12-28)
- [x] Casos `trigger-*`, `quality-*` y negativos escritos
- [x] **Puerta 2:** `claude plugin eval ./plugins/suite-turns` pasa, con delta positivo (2026-12-28, Sonnet, tres corridas: `q2` +0,33; `q1` y `q3` sin ganancia)

## Fase 3: Publicar en el marketplace
- [x] `version` y `CHANGELOG.md` (0.1.0; falta la fecha de publicación)
- [x] `claude plugin validate ./plugins/suite-turns --strict` y `claude plugin validate . --strict`
- [ ] Push hecho
- [ ] CI en verde en Windows, Ubuntu y macOS (`.github/workflows/suite-turns.yml`); si macOS pasa, corregir "Tested with" en el README, `compatibility` en SKILL.md y el CHANGELOG
- [ ] **Puerta 3:** instalada desde GitHub en una sesión limpia y se activa

## Fase 4: Otros agentes
- [ ] **Puerta 4:** `npx skills add ... --skill suite-turns` probado en un agente más; README actualizado

## Fase 5: Canales de Anthropic (opcional)
- [x] `node scripts/check-skill.mjs suite-turns --portable` sin errores
- [ ] claude.ai / API / directorio: no previsto. El directorio solo acepta texto de cuentas sin verificar, y esta skill no sirve sin sus scripts

## Fase 6: Seguridad (por release)
- [x] `scripts/` revisados (2026-12-28): sin red; `turn.mjs` ejecuta solo los comandos de la lista de `heavy.mjs`, sin shell; escriben en `~/.suite-turns`; sin secretos
- [x] `allowed-tools` no se usa (mínimo)
- [ ] **Puerta 6:** marcado para la versión ___
