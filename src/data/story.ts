export interface TunnelMemory {
  id: string;
  src: string;
  dateLabel: string;
  placeLabel: string;
  quote: string;
  z: number;
  x: number;
  y: number;
  mood: "warm" | "cold";
}

export interface TimedSubtitle {
  start: number;
  end: number;
  text: string;
}

export const TUNNEL_MEMORIES: TunnelMemory[] = [
  {
    id: "01-giraffes",
    src: "/media/01-giraffes.mp4",
    dateLabel: "OUTONO · 2033",
    placeLabel: "Salt Lake City",
    quote: "Por alguns minutos, o mundo inteiro parou de doer.",
    z: -18,
    x: -0.95,
    y: 0.35,
    mood: "warm",
  },
  {
    id: "02-the-lie",
    src: "/media/02-the-lie.mp4",
    dateLabel: "OUTONO · 2033",
    placeLabel: "A Mentira",
    quote: "«Jura pra mim.» Ele jurou. E ela fingiu que acreditou.",
    z: -36,
    x: 1.05,
    y: -0.35,
    mood: "warm",
  },
  {
    id: "03-museum",
    src: "/media/03-museum.mp4",
    dateLabel: "PRIMAVERA · 2037",
    placeLabel: "O Museu",
    quote: "Um aniversário inteiro sem medo. O céu dentro de um capacete.",
    z: -54,
    x: -1.1,
    y: 0.4,
    mood: "warm",
  },
  {
    id: "04-joel-hands",
    src: "/media/04-joel-hands.mp4",
    dateLabel: "2034",
    placeLabel: "Jackson",
    quote: "As mãos inteiras dele. A música que prometeu que nunca a perderia.",
    z: -72,
    x: 0.95,
    y: -0.3,
    mood: "warm",
  },
  {
    id: "05-seattle-rain",
    src: "/media/05-seattle-rain.mp4",
    dateLabel: "2038",
    placeLabel: "Seattle",
    quote: "O ódio prometeu silenciar a dor. Só multiplicou os fantasmas.",
    z: -90,
    x: -1.0,
    y: 0.42,
    mood: "cold",
  },
  {
    id: "06-santa-barbara",
    src: "/media/06-santa-barbara.mp4",
    dateLabel: "2039",
    placeLabel: "Santa Barbara",
    quote: "Exausta de sangrar, ela finalmente abriu as mãos.",
    z: -108,
    x: 0.85,
    y: -0.35,
    mood: "cold",
  },
];

// Frame-verified against encoded 08a-porch-again.mp4 and 08b-porch-forgive.mp4
export const AWAKENING_SUBTITLES = {
  scene07: {
    start: 2.0,
    end: 17.5,
    text: "Sem os dois dedos, até a música dele virou silêncio.",
  } as TimedSubtitle,
  rupture: {
    line1: "Na praia, ela não soltou a Abby por perdão.",
    line2: "Ela lembrou da noite antes de tudo acabar.",
  },
  scene08a: [
    {
      start: 1.8,
      end: 5.5,
      text: "«Se de alguma forma Deus me desse uma segunda chance naquele momento...»",
    },
    {
      start: 7.5,
      end: 11.4,
      text: "«...eu faria tudo de novo.»",
    },
  ] as TimedSubtitle[],
  scene08b: [
    {
      start: 1.4,
      end: 5.0,
      text: "«Eu não acho que um dia vou conseguir te perdoar por isso.»",
    },
    {
      start: 11.4,
      end: 14.8,
      text: "«Mas eu gostaria de tentar.»",
    },
    {
      start: 23.6,
      end: 27.0,
      text: "«Eu ia gostar disso.»",
    },
  ] as TimedSubtitle[],
};

export const CODA_BEATS = {
  beat1:
    "Tudo aquilo sempre foi na cabeça dela — tentando alcançar uma despedida que a vingança roubou.",
  beat2: "E quando o luto finalmente esgotou tudo o que sobrava…",
  beat3Top: "Quando você estiver perdido na escuridão —",
  beat3Main: "PROCURE PELA LUZ.",
};
