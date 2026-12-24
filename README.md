# Flexit Nordic card

A Home Assistant card for Flexit Nordic and EcoNordic ventilation units connected with the built-in
[Flexit Nordic (BACnet)](https://www.home-assistant.io/integrations/flexit_bacnet) integration.

Unofficial: not made, endorsed or supported by Flexit.

<picture>
  <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/rybickipiotr/flexit-nordic-card/main/docs/images/card.png">
  <source media="(prefers-reduced-motion: reduce)" srcset="https://raw.githubusercontent.com/rybickipiotr/flexit-nordic-card/main/docs/images/card-light.png">
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/rybickipiotr/flexit-nordic-card/main/docs/images/card.webp">
  <img src="https://raw.githubusercontent.com/rybickipiotr/flexit-nordic-card/main/docs/images/card-light.webp" alt="The card with a Nordic S7: the fans and the rotor turn and the air flows">
</picture>

## Features

- a cross-section of your unit with the temperatures, the fans, the rotor, the heater, the filter and the humidity;
  the card finds the unit and picks the drawing by its model and side, without any configuration
- what the unit does now and why (from Home Assistant 2027.1)
- the target temperature, the modes, and all the settings of the unit behind a button
- [charts of the last 24 hours](#last-24-hours) behind a button: the temperatures, the power of the heater, the states of
  the unit, the speeds of the fans and the rotor, and the humidity
- if you have them: the [power consumption](#power-consumption-optional-needs-a-separate-meter) from your own meter, and
  a choice of [where the outdoor air comes from](#air-intake-optional-needs-your-own-valve)
- light and dark themes, a layout that fits a phone screen, English and Polish

How much of it you get depends on the [version of Home Assistant](#version-of-home-assistant).

<img src="https://raw.githubusercontent.com/rybickipiotr/flexit-nordic-card/main/docs/images/phone.png" alt="The card on a phone" width="300">

### Last 24 hours

The button *Charts of the last 24 hours* unfolds three charts. Point at a time in one of them, with a mouse, a finger or
the arrow keys, and all of them show the values of that moment.

The temperatures, with the power of the heater and the states of the unit below them:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/rybickipiotr/flexit-nordic-card/main/docs/images/temperatures.png">
  <img src="https://raw.githubusercontent.com/rybickipiotr/flexit-nordic-card/main/docs/images/temperatures-light.png" alt="The temperatures of the four air streams in the last 24 hours, read at a time when the unit was dehumidifying">
</picture>

The speeds of the supply fan, the exhaust fan and the rotor of the heat exchanger, in percent:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/rybickipiotr/flexit-nordic-card/main/docs/images/speeds.png">
  <img src="https://raw.githubusercontent.com/rybickipiotr/flexit-nordic-card/main/docs/images/speeds-light.png" alt="The speeds of the two fans and the rotor in the same 24 hours, read at the same time">
</picture>

The humidity of the extract air:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/rybickipiotr/flexit-nordic-card/main/docs/images/humidity.png">
  <img src="https://raw.githubusercontent.com/rybickipiotr/flexit-nordic-card/main/docs/images/humidity-light.png" alt="The humidity of the extract air in the same 24 hours, read at the same time">
</picture>

## Version of Home Assistant

The card shows what the Flexit Nordic (BACnet) integration reports, and leaves out the rest. Some of the entities are only
now being added to the integration, so a newer Home Assistant shows more on the same card:

| Home Assistant | What the card shows |
|---|---|
| 2024.11 | the drawing, the modes, the filter, the charts of the temperatures, the heater and the speeds, the target temperature of the current mode, and the settings of the fans and the heater |
| 2025.3 | also the mode of the cooker hood and the setting of how long the fireplace mode lasts |
| 2026.11 | also the humidity of the extract air and its chart |
| 2027.1, not released yet | also what the unit does and why, for example dehumidifying or deicing, and the coloured strip of these states below the temperatures |
| in no version yet, still to be proposed | also the settings of the temperature of each mode, the humidity, the rapid humidity rise and the free cooling, and the time between the changes of the filter as set in the unit; until then the card assumes 6 months, or your `filter_months` |

The pictures here show a card that has all of it.

## Installation

With [HACS](https://hacs.xyz): open the menu → *Custom repositories*, add the address of this repository with the type
*Dashboard*, then download *Flexit Nordic card*.

By hand: copy `flexit-nordic-card.js` from the latest release to `config/www/` and add
`/local/flexit-nordic-card.js` as a *JavaScript module* in *Settings → Dashboards → Resources*.

Then add the card *Flexit Nordic* to a dashboard. Home Assistant 2026.6 or newer also suggests it, under *Community*,
when you pick an entity of your unit. In YAML:

```yaml
type: custom:flexit-nordic-card
```

## Power consumption (optional, needs a separate meter)

**The power consumption does not come from the Flexit Nordic (BACnet) integration.** A Flexit unit reports only the
power of its heater, not what the whole unit draws. To see that on the card, you need a sensor of your own from another
integration, for example a smart plug or an energy meter on the supply of the unit. Choose it as *Power meter* in the
editor of the card, or in YAML:

```yaml
type: custom:flexit-nordic-card
power_entity: sensor.my_smart_plug_power
```

Any `sensor` in W or kW will do. Without it the card works the same and only leaves the power consumption out.
The pictures here show a card with such a meter.

## Air intake (optional, needs your own valve)

Some houses have two ways for the outdoor air, for example an intake in the wall and an earth tube (a ground-coupled
heat exchanger), with a motorised valve between them. **The valve is not a part of the Flexit unit or of the
Flexit Nordic (BACnet) integration**: you need an entity of your own that moves it, for example a relay. The card then
shows which way is open and changes it with one tap, like the modes:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/rybickipiotr/flexit-nordic-card/main/docs/images/intake.png">
  <img src="https://raw.githubusercontent.com/rybickipiotr/flexit-nordic-card/main/docs/images/intake-light.png" alt="Two buttons, Wall and Earth tube" width="498">
</picture>

Choose the valve and name everything in the editor of the card, or in YAML:

```yaml
type: custom:flexit-nordic-card
intake_entity: switch.my_intake_valve
intake_name: Air intake
intake_positions:
  - state: "on"
    name: Wall
  - state: "off"
    name: Earth tube
```

- `intake_entity` can be a `switch`, `input_boolean`, `select`, `input_select`, `cover` or `valve`. A `sensor` or
  a `binary_sensor` only shows the position.
- `intake_name` is the heading, *Source of the air* when empty.
- `intake_positions` are the buttons, in your order. `state` is the state of the entity: `on` and `off`, `open` and
  `closed`, or an option of the list. Which of them means which way depends on how your valve is connected. A state
  that you leave out gets no button; without the whole list the card shows all the states with their names from
  Home Assistant.

Without `intake_entity` the card shows nothing about it.

## Settings

The button *Settings* at the bottom of the card unfolds everything that the integration lets you change in the unit:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/rybickipiotr/flexit-nordic-card/main/docs/images/settings.png">
  <img src="https://raw.githubusercontent.com/rybickipiotr/flexit-nordic-card/main/docs/images/settings-light.png" alt="The settings of a Nordic S7">
</picture>

- **Target temperature**: one for *Away* and one for *Home* and *High*, because the unit has only these two
- **Fans**: the speed of the supply and the extract fan in every mode
- **Fireplace**: how long the mode lasts
- **Humidity**: dehumidification above a setpoint, separately for *Home*, *Away* and *High*, with its delay and longest time
- **Rapid humidity rise**: dehumidification when the humidity goes up quickly, for example during a shower
- **Free cooling**: whether the unit may cool with the air from outside when needed, with its temperatures
- **Heater**: whether the unit may heat the supply air when needed

The limits and the steps come from the integration, and a change is sent to the unit a second after the last tap. What
your unit does not have is left out. The settings that belong to the current mode are in a lighter row. The settings of the
temperature of each mode, the humidity, the rapid humidity rise and the free cooling are not in Home Assistant yet, see [Version of Home Assistant](#version-of-home-assistant).

To hide the settings, use `show_settings: false`.

## Options

All of them are optional, and all but `entities` and `show_settings` are in the editor of the card.

| Option | Default | |
|---|---|---|
| `device_id` | the only unit | needed only with several units |
| `orientation` | `auto` | left- or right-hand version of the unit: `auto` (from the model), `left`, `right` |
| `power_entity` | – | a power sensor from outside the Flexit integration, see [Power consumption](#power-consumption-optional-needs-a-separate-meter) |
| `intake_entity` | – | a valve from outside the Flexit integration, see [Air intake](#air-intake-optional-needs-your-own-valve) |
| `intake_name` | *Source of the air* | the heading of its buttons |
| `intake_positions` | all the states | a list of `state` and `name`, in the order of the buttons |
| `hide` | – | a list of sections: `drawing`, `status`, `temperature`, `modes`, `indicators`, `chart`, `settings` |
| `show_settings` | `true` | `false` is the same as `settings` in `hide` |
| `read_only` | `false` | hides everything that changes the unit, and only shows the target temperature and the position of the intake valve |
| `filter_months` | as set in the unit, otherwise 6 | time between the changes of the filter |
| `filter_warning_days`, `filter_alert_days` | `30`, `0` | the filter turns yellow and red when no more days than this are left |
| `humidity_alert_below`, `humidity_warning_below`, `humidity_warning_above`, `humidity_alert_above` | `20`, `30`, `50`, `60` | limits of the colours of the humidity, in percent |
| `entities` | – | replaces single entities, by the names from `KEYS` in [`src/entities.ts`](src/entities.ts) |

What your unit or your [version of Home Assistant](#version-of-home-assistant) does not report is left out.

## Models

| Model | Drawing |
|---|---|
| Nordic S2, S3, S4, S7 | <img src="https://raw.githubusercontent.com/rybickipiotr/flexit-nordic-card/main/docs/images/s7-left.png" alt="" width="260"> |
| Nordic KS3 | <img src="https://raw.githubusercontent.com/rybickipiotr/flexit-nordic-card/main/docs/images/ks3.png" alt="" width="260"> |
| Nordic CL2, CL3, CL4 | <img src="https://raw.githubusercontent.com/rybickipiotr/flexit-nordic-card/main/docs/images/cl4.png" alt="" width="260"> |
| Nordic L6 | <img src="https://raw.githubusercontent.com/rybickipiotr/flexit-nordic-card/main/docs/images/l6.png" alt="" width="260"> |
| EcoNordic W4, WH4, WH4 XL | <img src="https://raw.githubusercontent.com/rybickipiotr/flexit-nordic-card/main/docs/images/wh4.png" alt="" width="260"> |

Tried only on a real right-hand Nordic S7. The other drawings follow the installation instructions, so please report
what differs from your unit. The way of the air inside is simplified. An L6 can be placed both ways and does not tell
which, so it may need `orientation`. A unit that the card does not know gets a general diagram of the four air streams.

## Languages

The card speaks the language that the user has chosen in Home Assistant. The texts are in
`src/translations/<language>.json`, English is the source, and what a translation lacks is shown in English. A state
of the unit that the card does not know is shown with the name from the integration.

To add a language, copy `en.json`, translate it and name it in `LANGUAGES` in `src/localize.ts`. `npm test` checks the
keys and the placeholders.

## Development

```bash
npm ci --ignore-scripts
npm test              # logic
npm run typecheck
npm run build         # dist/flexit-nordic-card.js
npm run test:browser  # rendering, needs Chromium for playwright-core
npm run images        # pictures of this page, or some of them: npm run images -- card phone
```

`dev/index.html` shows the card without Home Assistant, after `npm run build:dev`. To release, publish a release on
GitHub; a workflow builds the card, attaches it and checks the repository for HACS.
