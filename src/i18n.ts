const en = {
  "mode.away": "Away",
  "mode.home": "Home",
  "mode.high": "High",
  "mode.fireplace": "Fireplace",
  "mode.hood": "Cooker hood",
  "mode.off": "Off",

  "status.offline": "No connection to the unit",
  "status.offline.text": "Home Assistant gets no data from it. Check its power supply and network.",
  "status.off": "Ventilation is off",
  "status.off.text": "Nothing turns it back on by itself. Choose a mode to start the fans.",
  "status.normal": "Nothing calls for more ventilation.",
  "status.normal.mode": "The fans run as set for the “{mode}” mode.",
  "status.dehumidifying": "Dehumidification",
  "status.slope": "Humidity is rising fast, so the unit ventilates more.",
  "status.slope.max": "For {max} min at most.",
  "status.setpoint": "Humidity went above the set level, so the unit ventilates more.",
  "status.setpoint.value": "Humidity went above {setpoint}, so the unit ventilates more.",
  "status.cooling": "Free cooling",
  "status.cooling.text": "It is cooler outside than inside, so the unit cools the house with outdoor air.",
  "status.cooling.target": "It is cooler outside than inside, so the unit cools the house with outdoor air down to {target}°.",
  "status.cooling.rotor": "The rotor stands still so that it does not bring the heat back.",
  "status.deicing": "Frost builds up on the heat exchanger and the unit melts it. This is normal and ends by itself.",
  "status.air": "The unit ventilates more because the air quality got worse.",
  "status.fireplace": "Fireplace mode",
  "status.fireplace.time": "Fireplace mode, {minutes} min left",
  "status.fireplace.text": "More air is blown in than taken out, so that smoke stays out of the room.",
  "status.hood": "Cooker hood mode",
  "status.hood.text": "The fans run as set for the cooker hood.",
  "status.running": "Ventilation is running",
  "status.mode": "Mode: {mode}",
  "status.mode.text": "The fans run as set for this mode.",
  "status.filter": "Time to change the filters",

  "humidity": "Extract air humidity",
  "humidity.mark": "Mark: above {setpoint} the unit starts to dehumidify",
  "efficiency": "Efficiency reported by the unit",
  "efficiency.note": "The Flexit app shows the same value",
  "efficiency.rotor": "The rotor slows down when the supply air has reached the set temperature",
  "efficiency.still": "The fans stand still",
  "efficiency.heater": "The heater distorts the result",
  "efficiency.warm": "It is almost as warm outside as inside, or warmer",
  "efficiency.supply": "On the supply side: {value}",
  "filter": "Filter",
  "filter.day": "1 day",
  "filter.days": "{days} days",
  "filter.overdue": "overdue",
  "filter.hours": "{hours} of {period} hours",
  "power": "Power consumption",

  "air.supply": "Supply",
  "air.extract": "Extract",
  "air.outside": "Outdoor",
  "air.exhaust": "Exhaust",
  "rotor": "Rotor {speed}",
  "rotor.still": "Rotor stopped",
  "heater": "Heater",
};

export type TextKey = keyof typeof en;

const pl: Record<TextKey, string> = {
  "mode.away": "Poza domem",
  "mode.home": "Dom",
  "mode.high": "Wysoki",
  "mode.fireplace": "Kominek",
  "mode.hood": "Okap",
  "mode.off": "Wyłącz",

  "status.offline": "Brak połączenia z centralą",
  "status.offline.text": "Home Assistant nie dostaje z niej danych. Sprawdź jej zasilanie i sieć.",
  "status.off": "Wentylacja jest wyłączona",
  "status.off.text": "Nic nie włączy jej samo. Wybierz tryb, żeby wentylatory ruszyły.",
  "status.normal": "Nic nie wymusza mocniejszej wentylacji.",
  "status.normal.mode": "Wentylatory pracują z nastawami trybu „{mode}”.",
  "status.dehumidifying": "Osuszanie",
  "status.slope": "Wilgotność szybko rośnie, więc centrala mocniej wentyluje.",
  "status.slope.max": "Najdłużej przez {max} min.",
  "status.setpoint": "Wilgotność przekroczyła zadaną, więc centrala mocniej wentyluje.",
  "status.setpoint.value": "Wilgotność przekroczyła {setpoint}, więc centrala mocniej wentyluje.",
  "status.cooling": "Free cooling",
  "status.cooling.text": "Na zewnątrz jest chłodniej niż w domu, więc centrala chłodzi dom powietrzem z zewnątrz.",
  "status.cooling.target": "Na zewnątrz jest chłodniej niż w domu, więc centrala chłodzi dom powietrzem z zewnątrz do {target}°.",
  "status.cooling.rotor": "Rotor stoi, żeby nie oddawać ciepła z powrotem.",
  "status.deicing": "Na wymienniku zbiera się szron i centrala go topi. To normalne i mija samo.",
  "status.air": "Centrala mocniej wentyluje, bo pogorszyła się jakość powietrza.",
  "status.fireplace": "Tryb kominka",
  "status.fireplace.time": "Tryb kominka, jeszcze {minutes} min",
  "status.fireplace.text": "Nawiew jest mocniejszy od wywiewu, żeby dym nie cofał się do pokoju.",
  "status.hood": "Tryb okapu",
  "status.hood.text": "Wentylatory pracują z nastawami dla okapu.",
  "status.running": "Wentylacja pracuje",
  "status.mode": "Tryb: {mode}",
  "status.mode.text": "Wentylatory pracują z nastawami tego trybu.",
  "status.filter": "Filtry do wymiany",

  "humidity": "Wilgotność wywiewu",
  "humidity.mark": "Kreska: powyżej {setpoint} centrala zaczyna osuszać",
  "efficiency": "Sprawność według centrali",
  "efficiency.note": "Tyle samo pokazuje aplikacja Flexit",
  "efficiency.rotor": "Rotor zwalnia, gdy nawiew ma już zadaną temperaturę",
  "efficiency.still": "Wentylatory stoją",
  "efficiency.heater": "Nagrzewnica zniekształca wynik",
  "efficiency.warm": "Na zewnątrz jest prawie tak ciepło jak w domu albo cieplej",
  "efficiency.supply": "Po stronie nawiewu: {value}",
  "filter": "Filtr",
  "filter.day": "1 dzień",
  "filter.days": "{days} dni",
  "filter.overdue": "po terminie",
  "filter.hours": "{hours} z {period} godzin",
  "power": "Pobór prądu",

  "air.supply": "Nawiewane",
  "air.extract": "Wywiewane",
  "air.outside": "Czerpane",
  "air.exhaust": "Wyrzucane",
  "rotor": "Rotor {speed}",
  "rotor.still": "Rotor stoi",
  "heater": "Nagrzewnica",
};

export interface Texts {
  t(key: TextKey, vars?: Record<string, string | number>): string;
  /** Formats a number with a fixed number of decimals. */
  n(value: number, decimals?: number): string;
  /** Formats a percentage the way Home Assistant does: "35%" or "35 %", depending on the language. */
  p(value: number): string;
  watts(value: number): string;
}

export function texts(language: string): Texts {
  const table = language.startsWith("pl") ? pl : en;
  const n = (value: number, decimals = 0) =>
    new Intl.NumberFormat(language, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
      useGrouping: false,
    }).format(value);
  return {
    t: (key, vars = {}) => table[key].replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name])),
    n,
    p: (value) =>
      new Intl.NumberFormat(language, { style: "percent", maximumFractionDigits: 0 }).format(value / 100),
    watts: (value) => (value < 1000 ? `${n(value)} W` : `${n(value / 1000, 2)} kW`),
  };
}
