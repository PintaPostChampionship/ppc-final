import type { BookingVenueKey } from '../types';

// Profile ID autorizado para ver "Buscar clases"
export const BUSCAR_CLASES_ALLOWED_ID = "fb045715-86c6-48fc-88dc-c784fa5ed2bc";

// Tournament IDs ocultos de la home (accesibles solo por link directo)
export const HIDDEN_TOURNAMENT_IDS: string[] = [
  "2606f3ec-6145-47b0-9536-3e91ac04b02d", // Andrea Vivaldi - 1 Point Slam
  // Forest Cup ya es público — se quitó de HIDDEN para que aparezca en la grilla
];

// Profile IDs autorizados para ver el Dashboard Admin (además de role === 'admin' y capitanes)
export const DASHBOARD_ALLOWED_IDS: string[] = [
  "63423627-6cac-4876-b6eb-6a39440a45dd", // Patrick Kohler
  "965af7a2-92f1-49b0-8cfc-67d76bdf3d6e", // Ale Amunategui
];

// 🔹 CARRUSEL DE FOTOS ANTERIORES (home)
export const PHOTOS_BASE_PATH = '/fotos-anteriores';

export const highlightPhotos = [
  // PPC 2 – Foto 1 a 3
  {
    src: `${PHOTOS_BASE_PATH}/PPC2-Foto1.jpeg`,
    alt: 'Final PPC versión 2',
    caption: '',
  },
  {
    src: `${PHOTOS_BASE_PATH}/PPC2-Foto2.jpeg`,
    alt: 'Final PPC versión 2',
    caption: '',
  },

  // PPC 3 – Foto 1 a 3
  {
    src: `${PHOTOS_BASE_PATH}/PPC3-Foto1.jpeg`,
    alt: 'Final PPC versión 3',
    caption: '',
  },
  {
    src: `${PHOTOS_BASE_PATH}/PPC3-Foto2.jpeg`,
    alt: 'Final PPC versión 3',
    caption: '',
  },
  {
    src: `${PHOTOS_BASE_PATH}/PPC3-Foto3.jpg`,
    alt: 'Final PPC versión 3',
    caption: '',
  },
  {
    src: `${PHOTOS_BASE_PATH}/PPC3-Foto4.jpeg`,
    alt: 'Final PPC versión 3',
    caption: '',
  },

  // PPC 4 – Foto 1 a 3
  {
    src: `${PHOTOS_BASE_PATH}/PPC4-Foto1.jpeg`,
    alt: 'Final PPC versión 4',
    caption: '',
  },
  {
    src: `${PHOTOS_BASE_PATH}/PPC4-Foto2.jpeg`,
    alt: 'Final PPC versión 4',
    caption: '',
  },
  {
    src: `${PHOTOS_BASE_PATH}/PPC4-Foto3.jpeg`,
    alt: 'Final PPC versión 4',
    caption: '',
  },

  // PPC 5 – Foto 1 a 7
  ...[1, 2, 3, 4, 5, 6, 7].map(n => ({
    src: `${PHOTOS_BASE_PATH}/PPC5-Foto${n}.jpeg`,
    alt: 'Final PPC versión 5',
    caption: '',
  })),
];

// Foto de fondo del hero de la home ("Bienvenidos")
export const HOME_HERO_PHOTO = `${PHOTOS_BASE_PATH}/PPC5-Foto6.jpeg`;

export const BOOKING_VENUES = {
  highbury: {
    key: 'highbury' as BookingVenueKey,
    venue_slug: 'islington-tennis-centre',
    activity_slug: 'highbury-tennis',
    venue_label: 'Highbury Fields (Islington Tennis Centre)',
    activity_label: 'Highbury Tennis',
    courtOptions: Array.from({ length: 11 }, (_, i) => ({
      short: `Court ${i + 1}`,
      full: `Highbury Fields Tennis Court ${i + 1}`,
    })),
    defaultPreferences: ['Court 11', 'Court 10', 'Court 9'],
  },
  rosemary: {
    key: 'rosemary' as BookingVenueKey,
    venue_slug: 'islington-tennis-centre',
    activity_slug: 'rosemary-gardens-tennis',
    venue_label: 'Rosemary Gardens (Islington Tennis Centre)',
    activity_label: 'Rosemary Gardens Tennis',
    courtOptions: [
      { short: 'Court 1', full: 'Rosemary Gardens Tennis Court 1' },
      { short: 'Court 2', full: 'Rosemary Gardens Tennis Court 2' },
    ],
    defaultPreferences: ['Court 1', 'Court 2', ''],
  },
  indoor: {
    key: 'indoor' as BookingVenueKey,
    venue_slug: 'islington-tennis-centre',
    activity_slug: 'tennis-court-indoor',
    venue_label: 'Islington Indoor (Islington Tennis Centre)',
    activity_label: 'Islington Tennis Court (Indoor)',
    courtOptions: Array.from({ length: 6 }, (_, i) => ({
      short: `Court ${i + 1}`,
      full: `Indoor Court ${i + 1}`,
    })),
    defaultPreferences: ['Court 1', 'Court 2', 'Court 3'],
  },
  outdoor: {
    key: 'outdoor' as BookingVenueKey,
    venue_slug: 'islington-tennis-centre',
    activity_slug: 'tennis-court-outdoor',
    venue_label: 'Islington Outdoor (Islington Tennis Centre)',
    activity_label: 'Islington Tennis Court (Outdoor)',
    courtOptions: [
      { short: 'Court 1', full: 'Outdoor Court 1' },
      { short: 'Court 2', full: 'Outdoor Court 2' },
    ],
    defaultPreferences: ['Court 1', 'Court 2', ''],
  },
  swimming: {
    key: 'swimming' as BookingVenueKey,
    venue_slug: 'west-reservoir-centre',
    activity_slug: 'open-water-swimming',
    venue_label: 'West Reservoir Centre (Open Water Swimming)',
    activity_label: 'Open Water Swimming',
    courtOptions: Array.from({ length: 6 }, (_, i) => ({
      short: `Reservoir ${i + 1}`,
      full: `Open Water Swimming ${i + 1}`,
    })),
    defaultPreferences: ['Reservoir 1', 'Reservoir 2', 'Reservoir 3'],
  },
} as const;

/** Panel "Partidos buscando rival" dentro de la división. Oculto por ahora; poner en true para volver a mostrarlo. */
export const SHOW_SEEKING_OPPONENT_PANEL = false;
