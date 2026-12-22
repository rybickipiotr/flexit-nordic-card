# Flexit Nordic card

Home Assistant card for Flexit Nordic ventilation units connected with the
built-in [Flexit Nordic (BACnet)](https://www.home-assistant.io/integrations/flexit_bacnet)
integration. Unofficial: not made or endorsed by Flexit.

Work in progress.

## Languages

The card speaks the language that the user has chosen in Home Assistant. The
texts are in `src/translations/<language>.json`, English is the source, and what
a translation lacks is shown in English. A state of the unit that the card does
not know is shown with the name from the integration.

To add a language, copy `en.json`, translate it and name it in `LANGUAGES` in
`src/localize.ts`. `npm test` checks the keys and the placeholders.

## Development

```bash
npm ci --ignore-scripts
npm test              # logic
npm run typecheck
npm run build         # dist/flexit-nordic-card.js
npm run test:browser  # rendering, needs Chromium for playwright-core
```
