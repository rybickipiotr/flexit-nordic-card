# Flexit Nordic card

Home Assistant card for Flexit Nordic ventilation units connected with the
built-in [Flexit Nordic (BACnet)](https://www.home-assistant.io/integrations/flexit_bacnet)
integration. Unofficial: not made or endorsed by Flexit.

Work in progress.

## Development

```bash
npm ci --ignore-scripts
npm test              # logic
npm run typecheck
npm run build         # dist/flexit-nordic-card.js
npm run test:browser  # rendering, needs Chromium for playwright-core
```
