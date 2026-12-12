
import React, { useState, useEffect, useRef } from "react";
import { supabase } from './lib/supabaseClient';
import type { Session, User } from '@supabase/supabase-js';
import FindTennisCourt from './components/FindTennisCourt';
import BuscarClases from './components/BuscarClases';
import CourtFinder from './components/CourtFinder';
import { AdminDashboard } from './components/AdminDashboard';
import LiveScoreboard from './components/LiveScoreboard/LiveScoreboard';
import LiveMatchBanner from './components/LiveScoreboard/LiveMatchBanner';
import FriendlyMatchCreator from './components/FriendlyMatchCreator';
import GarminPairSection from './components/GarminPairSection';
import MatchAnalytics from './components/MatchAnalytics';
import { isEditor } from './components/LiveScoreboard/liveScoreUtils';
import { usePaymentStatus } from './hooks/usePaymentStatus';
import { usePushNotifications } from './hooks/usePushNotifications';
import { PaymentStatusIcon } from './components/PaymentStatusIcon';
import { PaymentModal } from './components/PaymentModal';
import type { Profile, PlayerCard, HistoricPlayer, Location, AvailabilitySlot, Tournament, Division, Registration, Match, MatchSet, Standings, BookingAdmin, BookingAccount, CourtBookingRequest, SocialEvent, PendingOnboarding, PPCNotif, BookingVenueKey } from './types';
import { isCalibrationTournamentByName, isOfficialMatchByTournamentId } from './lib/tournamentUtils';
import { formatISOToDDMMYYYY, parseDDMMYYYYToISO, tituloFechaEs, isTodayOrFuture, parseYMDLocal, formatDateLocal, dateKey } from './lib/dateUtils';
import { getPlayerStatsSummaryAll, getLeagueRegistrationsForPlayer, getLastLeagueEntryForPlayer, getFirstLeagueEntryForPlayer, getPrettyLeagueResultForPlayer, getDivisionNameByIdLocal, getAgeFromBirthDate } from './lib/playerUtils';
import { toTitleCase, uiName, capitaliseFirst, divisionLogoSrc, divisionColors, divisionIcon, tournamentLogoSrc, hofLeagueFromTournamentName, hofLeagueLabel, hofDivisionKey, hofDivisionLabel, hofYearFromTournament } from './lib/displayUtils';
import { dataURItoBlob, dataURLtoFile, resizeImage, avatarSrc, hasExplicitAvatar } from './lib/imageUtils';
import { compressAvailability, decompressAvailability, savePending, loadPending, clearPending, migrateLocalToSession, PENDING_KEY } from './lib/onboardingUtils';
import { BUSCAR_CLASES_ALLOWED_ID, DASHBOARD_ALLOWED_IDS, PHOTOS_BASE_PATH, highlightPhotos, BOOKING_VENUES, HIDDEN_TOURNAMENT_IDS, HOME_HERO_PHOTO, SHOW_SEEKING_OPPONENT_PANEL } from './lib/constants';
import { PlayerShowcaseCard } from './components/PlayerShowcaseCard';
import { BracketView, advanceWinner } from './components/BracketView';
import { NavPlayerSearch } from './components/NavPlayerSearch';
import { NavTournamentsSection } from './components/NavTournamentsSection';
import { PhotoCarousel3D } from './components/PhotoCarousel3D';
import { GoatRegistration } from './components/GoatRegistration';
import { ForestCupRegistration } from './components/ForestCupRegistration';
import { ProfileNudgeBanner } from './components/ProfileNudgeBanner';
import { ThemePicker } from './components/ThemePicker';
import { track, type UsageEvent } from './lib/usage';
import { matchProgress, matchesPerOpponent } from './lib/divisionProgress';
import { divisionProfileSummary } from './lib/profileCompletion';
import { isRegistrationOpen, isClosedError } from './lib/organizerUtils';
import { StreamingGuide } from './components/StreamingGuide';
import FinalsPreview from './components/FinalsPreview';
import LiveOverlay from './components/LiveScoreboard/LiveOverlay';
import { buildMatchScheduledPayload, buildMatchRescheduledPayload, buildResultLoadedPayload, determineRecipient } from './lib/notificationUtils';


// --- Canal para sincronizar sesión/estado entre pestañas ---
const authChannel = new BroadcastChannel('ppc-auth');

const App = () => {
  // Initialize all state with proper types
  const [session, setSession] = useState<any>(null);
  const [sessionUser, setSessionUser] = useState<User | null>(null);
  const [pendingAvatarFile, setPendingAvatarFile] = useState<File | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null); 
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [pendingAvatarPreview, setPendingAvatarPreview] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<Profile | null>(null);
  // Marca si el usuario eligió manualmente la cuenta de booking (para no sobreescribirla).
  const bookingAccountChosenManually = useRef(false);
  const [locations, setLocations] = useState<Location[]>([]);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [divisionsByTournament, setDivisionsByTournament] = useState<Record<string, Division[]>>({});
  const [divisions, setDivisions] = useState<Division[]>([]);
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [availabilitySlots, setAvailabilitySlots] = useState<AvailabilitySlot[]>([]);
  const [selectedPlayerAvailability, setSelectedPlayerAvailability] = useState<AvailabilitySlot[]>([]);  
  const [selectedPlayerAreas, setSelectedPlayerAreas] = useState<string[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [matchSets, setMatchSets] = useState<MatchSet[]>([]);
  const [standings, setStandings] = useState<Standings[]>([]);
  const [selectedDivision, setSelectedDivision] = useState<Division | null>(null);
  const [selectedPlayer, setSelectedPlayer] = useState<Profile | null>(null);
  const [playerCards, setPlayerCards] = useState<PlayerCard[]>([]);
  const pendingProfileTabRef = useRef<'ficha' | null>(null);
  const [playerProfileTab, setPlayerProfileTab] = useState<'overview' | 'ficha' | 'stats'>('overview');
  const [matchHistoryFilter, setMatchHistoryFilter] = useState<'official' | 'friendly'>('official');
  const [editingPlayerCard, setEditingPlayerCard] = useState<boolean>(false);
  const [playerCardForm, setPlayerCardForm] = useState<Partial<PlayerCard>>({});
  const [savingPlayerCard, setSavingPlayerCard] = useState<boolean>(false);
  const [playerCardSaveMessage, setPlayerCardSaveMessage] = useState<string>('');
  const [selectedMatchForResult, setSelectedMatchForResult] = useState<Match | null>(null);
  const [photos, setPhotos] = useState<string[]>([]);
  const [loginView, setLoginView] = useState(true);
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [newUser, setNewUser] = useState({ 
    name: '', 
    email: '', 
    password: '', 
    profilePic: '', 
    locations: [] as string[], 
    availability: {} as Record<string, string[]>,
    tournaments: [] as string[],
    division: '',
    postal_code: '',
  });
  const [hasCommitted, setHasCommitted] = useState(false);
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showHistoricTournaments, setShowHistoricTournaments] = useState(false);
  const [historicTab, setHistoricTab] = useState<'men' | 'women' | 'calibrations' | 'other'>('men');
  const [guestLoading, setGuestLoading] = useState(false);
  const [showHallOfFameView, setShowHallOfFameView] = useState(false);
  // Modo de visualización del Salón de la Fama (default: por división)
  const [hallOfFameViewMode, setHallOfFameViewMode] = useState<'edition' | 'division' | 'year'>('division');
  // Panel de filtros colapsable
  const [hallOfFameFiltersOpen, setHallOfFameFiltersOpen] = useState(false);
  // Filtros multi-select (Sets vacíos = "todos"). Guardamos ids de torneo y claves de división canónica.
  const [hallOfFameTournamentIds, setHallOfFameTournamentIds] = useState<Set<string>>(new Set());
  const [hallOfFameDivisionKeys, setHallOfFameDivisionKeys] = useState<Set<string>>(new Set());
  // Filtro por liga: 'all' | 'ppc' (hombres) | 'wppc' (mujeres)
  const [hallOfFameLeagueFilter, setHallOfFameLeagueFilter] = useState<'all' | 'ppc' | 'wppc'>('all');
  const [historicPlayers, setHistoricPlayers] = useState<HistoricPlayer[]>([]);
  const [birthDateInput, setBirthDateInput] = useState('');
  const [newMatch, setNewMatch] = useState({ 
    player1: '', 
    player2: '', 
    sets: [{ score1: '', score2: '' }], 
    division: '', 
    tournament: '',
    hadPint: false, 
    pintsCount: 1, // Tipo número
    location: '',
    location_details: '', // Campo añadido
    date: '', 
    time: '' 
  });
  const [showMap, setShowMap] = useState(false);
  const [crossDivisionMode, setCrossDivisionMode] = useState(false);
  const [friendlyMode, setFriendlyMode] = useState(false);
  const [crossDivisionSearch, setCrossDivisionSearch] = useState('');
  const [showBuscarClases, setShowBuscarClases] = useState(false);
  const [showCourtFinder, setShowCourtFinder] = useState(false);
  const [showMonitor, setShowMonitor] = useState(false);
  const [showMonitorTips, setShowMonitorTips] = useState(false);
  const [showMarcador, setShowMarcador] = useState(false);
  const [marcadorTab, setMarcadorTab] = useState("live");
  const [showStreamingGuide, setShowStreamingGuide] = useState(false);
  const [showMatchForms, setShowMatchForms] = useState(false);
  const [matchFormsTab, setMatchFormsTab] = useState<'schedule' | 'result'>('schedule');
  const [showTwitch, setShowTwitch] = useState(true);
  const [twitchLive, setTwitchLive] = useState(false);
  const [showAdminDashboard, setShowAdminDashboard] = useState(false);
  const [showFinalsPreview, setShowFinalsPreview] = useState(false);
  const [showGoatPage, setShowGoatPage] = useState(() => {
    const hash = window.location.hash.replace(/^#\/?/, '');
    return hash === 'registro-1-punto';
  });
  const [showForestCupPage, setShowForestCupPage] = useState(() => {
    const hash = window.location.hash.replace(/^#\/?/, '');
    return hash === 'forest-cup-registro';
  });
  const [overlayMatchId, setOverlayMatchId] = useState<string | null>(() => {
    const hash = window.location.hash.replace(/^#\/?/, '');
    const m = hash.match(/^overlay\/match\/([a-f0-9-]+)/i);
    if (m) return m[1];
    if (/^overlay\/latest/i.test(hash)) return 'latest';
    return null;
  });
  const [overlayTheme, setOverlayTheme] = useState<string>(() => {
    const hash = window.location.hash.replace(/^#\/?/, '');
    const m = hash.match(/^overlay\/(?:match\/[a-f0-9-]+|latest)\?(.+)$/i);
    if (m) {
      const params = new URLSearchParams(m[1]);
      return params.get('theme') || 'auto';
    }
    return 'auto';
  });
  const [liveMatchId, setLiveMatchId] = useState<string | null>(() => {
    // Inicializar desde el hash actual al cargar la página
    const hash = window.location.hash.replace(/^#\/?/, '');
    const m = hash.match(/^live\/match\/([a-f0-9-]+)$/i);
    return m ? m[1] : null;
  });
  const [showNavMenu, setShowNavMenu] = useState(() => window.innerWidth >= 1024);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [scrollToScheduleForm, setScrollToScheduleForm] = useState(false);
  const scheduleFormRef = useRef<HTMLDivElement>(null);
  const [inlineScheduleOpponent, setInlineScheduleOpponent] = useState<string | null>(null);
  const [inlineScheduleData, setInlineScheduleData] = useState({ date: '', time: '', location: '', location_details: '' });
  const [cameFromHistoric, setCameFromHistoric] = useState(false);
  const [embedLoaded, setEmbedLoaded] = useState(false);
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [newRegistration, setNewRegistration] = useState({ tournamentId: '', divisionId: '' }); 
  const [registrationStep, setRegistrationStep] = useState(1);
  const [pickedTournamentId, setPickedTournamentId] = useState<string>('');
  const [pickedDivisionId, setPickedDivisionId] = useState<string>('');
  const [selectedTournament, setSelectedTournament] = useState<Tournament | null>(null);

  // Uso anónimo: qué sección está viendo la persona (contadores agregados, sin datos personales)
  const currentUsageView: UsageEvent =
    showAdminDashboard ? 'view_admin' :
    showHallOfFameView ? 'view_hall_of_fame' :
    showHistoricTournaments ? 'view_historic' :
    (showCourtFinder || showBuscarClases || showMap) ? 'view_courts' :
    (showMarcador || showMonitor) ? 'view_scoreboard' :
    selectedPlayer ? 'view_player' :
    selectedDivision ? 'view_division' :
    selectedTournament ? 'view_tournament' : 'view_home';
  useEffect(() => { track(currentUsageView); }, [currentUsageView]);
  const [tournamentTab, setTournamentTab] = useState<'overview' | 'playoffs' | 'play'>('overview');
  const [playoffsDivisionFilter, setPlayoffsDivisionFilter] = useState<string>('all');

  // Payment status from Google Sheets
  const { paymentMap, reportPayment, reporting, reportError } = usePaymentStatus(selectedTournament?.season ?? null);
  const [paymentTargetId, setPaymentTargetId] = useState<string | null>(null);

  // Push notifications
  const { isSupported: pushSupported, permission: pushPermission, isSubscribed: pushSubscribed, subscribe: pushSubscribe, unsubscribe: pushUnsubscribe, isLoading: pushLoading } = usePushNotifications(currentUser?.id ?? null);
  const [pushBannerDismissed, setPushBannerDismissed] = useState(false);

  const handleConfirmPayment = async () => {
    if (!paymentTargetId || !selectedTournament?.season) return;
    await reportPayment(paymentTargetId, selectedTournament.season);
    if (!reportError) {
      setPaymentTargetId(null);
    }
  };

  const [showAvailability, setShowAvailability] = useState(false);
  const [editProfile, setEditProfile] = useState(false);
  const [editUser, setEditUser] = useState({ 
    name: '', 
    email: '', 
    password: '', 
    profilePic: '',
    locations: [] as string[],
    availability: {} as Record<string, string[]>,
    postal_code: '',
    nickname: '', 
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notifs, setNotifs] = useState<PPCNotif[]>([]);
  const seenPendingIdsRef = useRef<Set<string>>(new Set())  
  const [editingMatch, setEditingMatch] = useState<Match | null>(null);
  const [editedMatchData, setEditedMatchData] = useState({
    sets: [{ score1: '', score2: '' }],
    hadPint: false,
    pintsCount: '1',
    anecdote : '',
  });
  const [editingSchedule, setEditingSchedule] = useState<Match | null>(null);
  const [editedSchedule, setEditedSchedule] = useState<{
    date: string;
    time: string;
    locationName: string;      // nombre legible de locations[]
    location_details: string;  // texto libre
  }>({ date: '', time: '', locationName: '', location_details: '' });

  const getBookingVenueConfig = (activitySlug?: string | null) => {
    if (activitySlug === BOOKING_VENUES.rosemary.activity_slug) {
      return BOOKING_VENUES.rosemary;
    }
    if (activitySlug === BOOKING_VENUES.swimming.activity_slug) {
      return BOOKING_VENUES.swimming;
    }
    if (activitySlug === BOOKING_VENUES.indoor.activity_slug) {
      return BOOKING_VENUES.indoor;
    }
    if (activitySlug === BOOKING_VENUES.outdoor.activity_slug) {
      return BOOKING_VENUES.outdoor;
    }
    return BOOKING_VENUES.highbury;
  };

  const [bookingAdmins, setBookingAdmins] = useState<BookingAdmin[]>([]);
  const [bookingAccounts, setBookingAccounts] = useState<BookingAccount[]>([]);
  const [courtRequests, setCourtRequests] = useState<CourtBookingRequest[]>([]);

  const [showBookingPanel, setShowBookingPanel] = useState(false);
  const [bookingPanelTab, setBookingPanelTab] = useState<'crear' | 'reservas' | 'stats'>('crear');
  const [courtStats, setCourtStats] = useState<Array<{ day_of_week: number; court_number: number; pct: number }>>([]);
  const [reservasFilter, setReservasFilter] = useState<string>('mine');
  const [betterBookings, setBetterBookings] = useState<Array<{
    id: string;
    better_booking_id: number;
    starts_at: string;
    ends_at: string;
    court_name: string;
    venue_name: string;
    status: string;
    can_cancel: boolean;
    cancel_cut_off: string | null;
    booking_account_id: string;
  }>>([]);
  const [cancellingBookingId, setCancellingBookingId] = useState<string | null>(null);
  const [loadingBetterBookings, setLoadingBetterBookings] = useState(false);
  const [savingBooking, setSavingBooking] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [accountCredits, setAccountCredits] = useState<Record<string, { credits: number; updatedAt: string; costHighbury: number | null; costRosemary: number | null }>>({});

  const [bookingHistoryLimit, setBookingHistoryLimit] = useState<'5' | '10' | '20' | 'all'>('10');
  const [bookingHistoryStatusFilter, setBookingHistoryStatusFilter] = useState<'all' | 'BOOKED' | 'CANCELLED' | 'EXPIRED' | 'CLOSED' | 'FAILED'>('all');
  const [bookingHistoryPlayerFilter, setBookingHistoryPlayerFilter] = useState<string>('mine');

  const [newBooking, setNewBooking] = useState<{
    better_account_id: string;
    venue_slug: string;
    activity_slug: string;
    target_date: string;     // input date 'YYYY-MM-DD'
    start_time: string;      // 'HH:MM' (ej. '19:00')
    preferred_court_name_1: string;
    preferred_court_name_2: string,
    preferred_court_name_3: string,
  }>({
    better_account_id: '',
    venue_slug: BOOKING_VENUES.highbury.venue_slug,
    activity_slug: BOOKING_VENUES.highbury.activity_slug,
    target_date: '',
    start_time: '19:00',
    preferred_court_name_1: '',
    preferred_court_name_2: '',
    preferred_court_name_3: '',
  });

  const [editingRequestId, setEditingRequestId] = useState<string | null>(null);
  const selectedBookingVenue = getBookingVenueConfig(newBooking.activity_slug);
  const courtNames = selectedBookingVenue.courtOptions.map(c => c.short);

  const handleBookingVenueChange = (venueKey: BookingVenueKey) => {
    const cfg = BOOKING_VENUES[venueKey];

    // Rango de horas por venue:
    // Islington Indoor: inicio 07:00–22:00 (último bloque 22:00–23:00).
    // Islington Outdoor: inicio 07:00–21:00 (último bloque 21:00–22:00).
    // Highbury/Rosemary: inicio 08:00–20:00 (último bloque 20:00–21:00).
    // Si la hora actual queda fuera del rango del nuevo venue, reseteamos a 19:00.
    const isIndoor = cfg.activity_slug === BOOKING_VENUES.indoor.activity_slug;
    const isOutdoor = cfg.activity_slug === BOOKING_VENUES.outdoor.activity_slug;
    const minStartHour = (isIndoor || isOutdoor) ? 7 : 8;
    const maxStartHour = isIndoor ? 22 : isOutdoor ? 21 : 20;

    setNewBooking(prev => {
      const curHour = parseInt((prev.start_time || '19:00').split(':')[0], 10);
      const safeStart = (isNaN(curHour) || curHour > maxStartHour || curHour < minStartHour)
        ? '19:00'
        : prev.start_time;
      return {
        ...prev,
        venue_slug: cfg.venue_slug,
        activity_slug: cfg.activity_slug,
        start_time: safeStart,
        preferred_court_name_1: '',
        preferred_court_name_2: '',
        preferred_court_name_3: '',
      };
    });
  };  

  const [socialEvents, setSocialEvents] = useState<SocialEvent[]>([]);

  // Andrea Vivaldi tournament banner data
  const [avTournamentCount, setAvTournamentCount] = useState(0);
  const [avTournamentProfileIds, setAvTournamentProfileIds] = useState<string[]>([]);

  // Sub Fase de Grupos (Placement) – UI state (Edición 3)
  const [placementGroup, setPlacementGroup] = useState<'A' | 'B' | 'C' | 'D'>('A');
  // Switch de vistas para Edición 3 (escalable a futuras fases)
  const [e3View, setE3View] = useState<'main' | 'groups'>('main');

  // ── Twitch live detection polling ──
  useEffect(() => {
    let cancelled = false;
    async function checkTwitch() {
      try {
        const resp = await fetch('/api/twitch-status');
        if (!resp.ok) return;
        const data = await resp.json();
        if (!cancelled) setTwitchLive(data.live === true);
      } catch { /* ignore */ }
    }
    checkTwitch();
    const interval = setInterval(checkTwitch, 60_000);
    return () => { cancelled = true; clearInterval(interval); };
  }, []);

  useEffect(() => {
    setPlacementGroup('A');
    setE3View('main');
  }, [selectedTournament?.id]);

  // -------- Helpers: resolve player from profiles OR historic_players --------

  type AnyPlayer = {
    id: string;
    name?: string | null;
    avatar_url?: string | null;
  };

  const getAnyPlayerById = (id?: string | null): AnyPlayer | null => {
    if (!id) return null;

    const p = profiles.find(x => x.id === id);
    if (p) return p as AnyPlayer;

    const h = historicPlayers.find(x => x.id === id);
    if (h) return h as AnyPlayer;

    return null;
  };

  const getAnyPlayerName = (id?: string | null): string => {
    return getAnyPlayerById(id)?.name ?? '—';
  };

  const getAnyPlayerAvatarUrl = (id?: string | null): string | null => {
    return getAnyPlayerById(id)?.avatar_url ?? null;
  };

  // ---------------- Playoffs helpers ----------------

  const isPlayoffsMatch = (m: Match) =>
    m.phase === 'finals_main' || m.phase === 'finals_repechage';

  const isDivisionLeagueMatch = (m: Match, divisionId: string) => {
    if (m.division_id !== divisionId) return false;
    if (isPlayoffsMatch(m)) return false; // 👈 clave
    return true;
  };

  const getPlayoffsMatchesForTournament = (tournamentId: string) =>
    matches.filter(m => m.tournament_id === tournamentId && isPlayoffsMatch(m));

  const winnerIdFromMatch = (m: Match): string | null => {
    // OJO: asumimos el mapping actual de tu app:
    // player1_* corresponde a home, player2_* corresponde a away.
    // Si algún día esto cambia, lo ajustamos aquí (solo UI).
    const a = m.player1_sets_won;
    const b = m.player2_sets_won;
    if (a == null || b == null) return null;
    if (a > b) return m.home_player_id ?? null;
    if (b > a) return m.away_player_id ?? null;
    return null;
  };

  const scoreLineForMatch = (m: Match) => {
    // 1) Prefer match_sets if present (set-by-set games)
    const sets = (matchSets || [])
      .filter(s => s.match_id === m.id)
      .slice()
      .sort((a, b) => (a.set_number ?? 0) - (b.set_number ?? 0));

    if (sets.length > 0) {
      return sets.map(s => `${s.p1_games}-${s.p2_games}`).join('  ');
    }

    // 2) Fallback: total games from matches row if you didn't insert match_sets
    if (typeof m.player1_games_won === 'number' && typeof m.player2_games_won === 'number') {
      return `${m.player1_games_won}-${m.player2_games_won}`;
    }

    // 3) Last fallback: sets only
    if (typeof m.player1_sets_won === 'number' && typeof m.player2_sets_won === 'number') {
      return `${m.player1_sets_won}-${m.player2_sets_won}`;
    }

    return '—';
  };


  type PlayoffsBlock = {
    sf1?: Match;
    sf2?: Match;
    final?: Match;
    championId?: string | null;
  };

  // Arma el bracket principal (finals_main) usando knockout_round + bracket_position
  const buildMainPlayoffsBlock = (tournamentId: string, divisionId: string): PlayoffsBlock => {
    const list = matches.filter(m =>
      m.tournament_id === tournamentId &&
      m.division_id === divisionId &&
      m.phase === 'finals_main'
    );

    const sf = list.filter(m => m.knockout_round === 'SF');
    const final = list.find(m => m.knockout_round === 'F' && (m.bracket_position ?? 1) === 1);

    const sf1 = sf.find(m => (m.bracket_position ?? 1) === 1);
    const sf2 = sf.find(m => (m.bracket_position ?? 2) === 2);

    const championId = final ? winnerIdFromMatch(final) : null;

    return { sf1, sf2, final, championId };
  };

  // Repechaje: lista (1 o varios)
  const buildRepechageMatches = (tournamentId: string, divisionId: string): Match[] => {
    return matches
      .filter(m =>
        m.tournament_id === tournamentId &&
        m.division_id === divisionId &&
        m.phase === 'finals_repechage'
      )
      .sort((a, b) => {
        const da = new Date(a.date).getTime();
        const db = new Date(b.date).getTime();
        return (isNaN(da) ? 0 : da) - (isNaN(db) ? 0 : db);
      });
  };

  const playoffRoundRank = (m: Match) => {
    if (m.phase === 'finals_main' && m.knockout_round === 'SF') return 1;
    if (m.phase === 'finals_main' && m.knockout_round === 'F') return 2;
    if (m.phase === 'finals_repechage') return 3;
    return 99;
  };

  const playoffTypeLabel = (m: Match) => {
    if (m.phase === 'finals_repechage') return 'Repechaje';
    if (m.phase === 'finals_main' && m.knockout_round === 'SF') return 'Semifinal';
    if (m.phase === 'finals_main' && m.knockout_round === 'F') return 'Final';
    return 'Playoff';
  };

  const getMatchHomeId = (m: any) => m?.home_player_id ?? m?.home_historic_player_id ?? null;
  const getMatchAwayId = (m: any) => m?.away_player_id ?? m?.away_historic_player_id ?? null;



  // Para tournament_registrations: profile_id OR historic_player_id
  const getRegistrationName = (r: { profile_id?: string | null; historic_player_id?: string | null }): string => {
    if (r.profile_id) return getAnyPlayerName(r.profile_id);
    if (r.historic_player_id) return getAnyPlayerName(r.historic_player_id);
    return '—';
  };

  const getRegistrationAvatarUrl = (r: { profile_id?: string | null; historic_player_id?: string | null }): string | null => {
    if (r.profile_id) return getAnyPlayerAvatarUrl(r.profile_id);
    if (r.historic_player_id) return getAnyPlayerAvatarUrl(r.historic_player_id);
    return null;
  };

  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const timeSlots = ['Morning (07:00-12:00)', 'Afternoon (12:00-18:00)', 'Evening (18:00-22:00)'];
  const locationsList = ['South', 'Southeast', 'Southwest', 'North', 'Northeast', 'Northwest', 'Central', 'West', 'East'];

  const abbreviateLocation = (location: string) => {
    const abbreviations: Record<string, string> = {
      'South': 'S',
      'Southeast': 'SE',
      'Southwest': 'SW',
      'North': 'N',
      'Northeast': 'NE',
      'Northwest': 'NW',
      'Central': 'C',
      'West': 'W',
      'East': 'E'
    };
    return abbreviations[location] || location;
  };

  function getAvailabilityLabel(startTime?: string | null) {
    const start = String(startTime || '').slice(0, 5);

    if (start === '07:00') return 'Morning';
    if (start === '12:00') return 'Afternoon';
    if (start === '18:00') return 'Evening';

    return null;
  }

  function getPlayerAvailabilityMap(slots: AvailabilitySlot[]) {
    const map: Record<string, Record<string, string[]>> = {};

    slots.forEach(slot => {
      const day = days[slot.day_of_week];
      const label = getAvailabilityLabel(slot.start_time);
      if (!day || !label) return;

      if (!map[slot.profile_id]) map[slot.profile_id] = {};
      if (!map[slot.profile_id][day]) map[slot.profile_id][day] = [];
      if (!map[slot.profile_id][day].includes(label)) {
        map[slot.profile_id][day].push(label);
      }
    });

    return map;
  }

  function divisionRank(name?: string | null) {
    const n = (name || '').trim().toLowerCase();

    if (n === 'oro') return 1;
    if (n === 'plata') return 2;
    if (n === 'bronce') return 3;
    if (n === 'cobre') return 4;
    if (n === 'hierro') return 5;
    if (n === 'diamante') return 6;

    return 99;
  }

  function getStandingZone(
    position: number,
    totalPlayers: number,
    division?: Division | null
  ): string {
    if (!division) return '';

    const directPromotion = division.direct_promotion_slots ?? 0;
    const promotionPlayoff = division.promotion_playoff_slots ?? 0;
    const relegationPlayoff = division.relegation_playoff_slots ?? 0;
    const directRelegation = division.direct_relegation_slots ?? 0;

    if (position <= directPromotion) {
      return 'bg-emerald-100 border-l-4 border-emerald-500';
    }

    if (position <= directPromotion + promotionPlayoff) {
      return 'bg-emerald-50 border-l-4 border-emerald-300';
    }

    const directRelegationStart = totalPlayers - directRelegation + 1;
    const relegationPlayoffStart = totalPlayers - directRelegation - relegationPlayoff + 1;

    if (
      relegationPlayoff > 0 &&
      position >= relegationPlayoffStart &&
      position < directRelegationStart
    ) {
      return 'bg-rose-50 border-l-4 border-rose-300';
    }

    if (directRelegation > 0 && position >= directRelegationStart) {
      return 'bg-rose-100 border-l-4 border-rose-500';
    }

    return '';
  }

  function hasDivisionZones(division?: Division | null): boolean {
    if (!division) return false;

    return (
      (division.direct_promotion_slots ?? 0) > 0 ||
      (division.promotion_playoff_slots ?? 0) > 0 ||
      (division.relegation_playoff_slots ?? 0) > 0 ||
      (division.direct_relegation_slots ?? 0) > 0
    );
  }

  // 1) Migrar cualquier dato viejo y precargar pending para esta pestaña
  useEffect(() => {
    migrateLocalToSession();

    // Si tenías lógica que re-hidrata newUser al abrir la página, úsala aquí:
    const p = loadPending();
    if (p) {
      // Solo setea lo que realmente uses en el formulario:
      setNewUser(n => ({
        ...n,
        name: p.name ?? n.name,
        email: p.email ?? n.email,
        // @ts-ignore si usas preview
        profilePic: p.profilePic ?? n.profilePic,
        locations: p.locations ?? n.locations,
        // @ts-ignore availability si la manejas en UI
        availability: (p as any).availability ?? n.availability,
        division: p.division ?? n.division,
        tournaments: p.tournament ? [p.tournament] : n.tournaments,
        postal_code: (p as any).postal_code ?? n.postal_code,
      }));
    }

    // 2) Sincronizar entre pestañas:
    const onStorage = (ev: StorageEvent) => {
      // a) si cambia el token de Supabase en otra pestaña, recarga sesión aquí
      if (ev.key && ev.key.startsWith('sb-') && ev.key.includes('auth-token')) {
        // fuerza una recarga suave de la sesión
        supabase.auth.getSession().then(({ data: { session } }) => {
          setSession(session);
          if (session?.user) {
            loadInitialData(session.user.id);
          }
        });
      }
      // b) si otra pestaña limpió/actualizó el pending, refleja el cambio
      if (ev.key === PENDING_KEY) {
        const p2 = loadPending();
        if (!p2) {
          // otra pestaña completó el onboarding -> limpia aquí
          // (opcional) reset de newUser si quieres
        }
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);


  useEffect(() => {
    const map: Record<string, Division[]> = {};

    divisions.forEach(d => {
      (map[d.tournament_id] ||= []).push(d);
    });

    Object.keys(map).forEach(tournamentId => {
      map[tournamentId] = map[tournamentId]
        .slice()
        .sort((a, b) => {
          const ra = divisionRank(a.name);
          const rb = divisionRank(b.name);

          if (ra !== rb) return ra - rb;
          return (a.name || '').localeCompare((b.name || ''), 'es');
        });
    });

    setDivisionsByTournament(map);
  }, [divisions]);

  
  function slotToTimes(slot: string): { start: string; end: string } {
    if (slot.startsWith('Morning'))   return { start: '07:00', end: '12:00' };
    if (slot.startsWith('Afternoon')) return { start: '12:00', end: '18:00' };
    if (slot.startsWith('Evening'))   return { start: '18:00', end: '22:00' };
    return { start: '00:00', end: '23:59' };
  }

  const DAY_MAP: Record<string, number> = {
    Sunday: 0, Monday: 1, Tuesday: 2, Wednesday: 3,
    Thursday: 4, Friday: 5, Saturday: 6,
  };

  const SLOT_MAP: Record<string, { start: string; end: string }> = {
    'Morning (07:00-12:00)':  { start: '07:00', end: '12:00' },
    'Afternoon (12:00-18:00)':{ start: '12:00', end: '18:00' },
    'Evening (18:00-22:00)':  { start: '18:00', end: '22:00' },
  };


  function parseDateSafe(d: string | Date): Date {
    if (d instanceof Date) return d;
    const clean = String(d).split('|')[0].trim(); // por si llega “fecha | algo”
    const dt = new Date(clean);
    if (!isNaN(dt.getTime())) return dt;
    const m = clean.match(/^(\d{4})-(\d{2})-(\d{2})/); // YYYY-MM-DD
    return m ? new Date(`${m[1]}-${m[2]}-${m[3]}T00:00:00Z`) : new Date();
  }

  const formatDate = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;

  const todayPlus1 = (() => {
    const d = new Date();
    d.setHours(0,0,0,0);
    d.setDate(d.getDate() + 1);
    return d;
  })();
  const minDate = formatDate(todayPlus1);

  // Para agendar partidos: permitir desde hoy
  const minDateToday = (() => {
    const d = new Date();
    d.setHours(0,0,0,0);
    return formatDate(d);
  })();

  function hasActiveMatchWith(
    meId: string,
    oppId: string,
    tournamentId: string,
    divisionId: string
  ) {
    return matches.some(m =>
      m.tournament_id === tournamentId &&
      m.division_id === divisionId &&
      (m.status === 'scheduled' || m.status === 'pending') &&
      (
        (m.home_player_id === meId && m.away_player_id === oppId) ||
        (m.home_player_id === oppId && m.away_player_id === meId)
      )
    );
  }


  // Trata 'YYYY-MM-DD' como fecha LOCAL (sin zona)
  // ── Calendar helpers ──────────────────────────────────────────────────────
  function buildCalendarData(match: Match) {
    const p1 = profiles.find(p => p.id === match.home_player_id);
    const p2 = match.away_player_id ? profiles.find(p => p.id === match.away_player_id) : null;
    const divisionName = divisions.find(d => d.id === match.division_id)?.name ?? '';
    const locationName = [
      locations.find(l => l.id === match.location_id)?.name,
      match.location_details,
    ].filter(Boolean).join(' - ') || 'Por definir';
    const title = `PPC: ${p1?.name ?? 'J1'} vs ${p2?.name ?? 'J2'}${divisionName ? ` (${divisionName})` : ''}`;
    const description = `Partido PPC Tennis${divisionName ? ` - ${divisionName}` : ''}`;
    const dateStr = match.date ? match.date.slice(0, 10) : '';
    const timeStr = match.time ? match.time.slice(0, 5) : '12:00';
    const [hh, mm] = timeStr.split(':').map(Number);
    const [yy, mo, dd] = dateStr.split('-').map(Number);
    const pad = (n: number) => String(n).padStart(2, '0');
    const startDT = `${yy}${pad(mo)}${pad(dd)}T${pad(hh)}${pad(mm)}00`;
    const endHH = hh + 1 < 24 ? hh + 1 : 23;
    const endDT = `${yy}${pad(mo)}${pad(dd)}T${pad(endHH)}${pad(mm)}00`;
    const icsLines = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//PPC Tennis//ES',
      'BEGIN:VEVENT',
      `DTSTART:${startDT}`, `DTEND:${endDT}`,
      `SUMMARY:${title}`, `DESCRIPTION:${description}`, `LOCATION:${locationName}`,
      'END:VEVENT', 'END:VCALENDAR',
    ].join('\r\n');
    const googleUrl = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(title)}&dates=${startDT}/${endDT}&details=${encodeURIComponent(description)}&location=${encodeURIComponent(locationName)}`;
    const outlookUrl = `https://outlook.live.com/calendar/0/deeplink/compose?subject=${encodeURIComponent(title)}&startdt=${yy}-${pad(mo)}-${pad(dd)}T${pad(hh)}:${pad(mm)}:00&enddt=${yy}-${pad(mo)}-${pad(dd)}T${pad(endHH)}:${pad(mm)}:00&body=${encodeURIComponent(description)}&location=${encodeURIComponent(locationName)}`;
    return { title, icsLines, googleUrl, outlookUrl, hasDate: !!dateStr };
  }

  function downloadIcs(match: Match) {
    const { icsLines, title } = buildCalendarData(match);
    const blob = new Blob([icsLines], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.replace(/[^a-z0-9]/gi, '_')}.ics`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function AddToCalendarButton({ match }: { match: Match }) {
    const { googleUrl, outlookUrl, hasDate } = buildCalendarData(match);
    const [open, setOpen] = React.useState(false);
    if (!hasDate) return null;
    return (
      <div className="relative inline-block">
        <button
          onClick={() => setOpen(o => !o)}
          className="text-xs text-indigo-600 hover:text-indigo-800 underline underline-offset-2 transition"
        >
          📅 Agregar al calendario
        </button>
        {open && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
            <div className="absolute left-0 mt-1 z-50 bg-white border border-gray-200 rounded-xl shadow-lg py-1 min-w-[180px]">
              <a href={googleUrl} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)}
                className="flex items-center gap-2 px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50">
                <img src="https://www.google.com/favicon.ico" alt="" className="w-4 h-4" />
                Google Calendar
              </a>
              <a href={outlookUrl} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)}
                className="flex items-center gap-2 px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50">
                <span className="text-base leading-none">📧</span>
                Outlook
              </a>
              <button onClick={() => { downloadIcs(match); setOpen(false); }}
                className="flex items-center gap-2 w-full px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50">
                <span className="text-base leading-none">📥</span>
                Apple / Otro (.ics)
              </button>
            </div>
          </>
        )}
      </div>
    );
  }

  type GroupRow = {
    playerId: string;
    name: string;
    P: number;   // played
    W: number;
    L: number;
    Pts: number;
    SW: number;  // sets won
    SL: number;  // sets lost
    SD: number;  // set diff
    GW: number;  // games won
    GL: number;  // games lost
    GD: number;  // game diff
  };

  // Calcula sets ganados/perdidos del match DESDE LA PERSPECTIVA del playerId
  function setsForPlayer(match: Match, playerId: string) {
    const isHome = match.home_player_id === playerId;

    const sw = isHome ? (match.player1_sets_won ?? 0) : (match.player2_sets_won ?? 0);
    const sl = isHome ? (match.player2_sets_won ?? 0) : (match.player1_sets_won ?? 0);

    return { sw, sl };
  }

  // Suma games por match desde match_sets (p1_games/p2_games) y los adapta a playerId
  function gamesForPlayer(match: Match, playerId: string, matchSets: any[]) {
    const isHome = match.home_player_id === playerId;

    const sets = matchSets
      .filter(s => s.match_id === match.id)
      .sort((a, b) => a.set_number - b.set_number);

    let gw = 0;
    let gl = 0;

    sets.forEach(s => {
      const p1 = Number(s.p1_games ?? 0);
      const p2 = Number(s.p2_games ?? 0);

      if (isHome) {
        gw += p1;
        gl += p2;
      } else {
        gw += p2;
        gl += p1;
      }
    });

    return { gw, gl };
  }

  // Standings de un grupo usando partidos played
  function buildPlacementStandings(groupMatches: Match[], matchSets: any[]) {
    const played = groupMatches.filter(m => m.status === 'played' && getMatchHomeId(m) && getMatchAwayId(m));

    // set de jugadores del grupo (solo los que aparecen en matches)
    const playerIds = Array.from(
      new Set(
        played.flatMap(m => [getMatchHomeId(m), getMatchAwayId(m)].filter(Boolean) as string[])
      )
    );

    const rows: Record<string, GroupRow> = {};

    playerIds.forEach(pid => {
      const p = getAnyPlayerById(pid);
      rows[pid] = {
        playerId: pid,
        name: uiName(p?.name) || 'Unknown',
        P: 0, W: 0, L: 0, Pts: 0,
        SW: 0, SL: 0, SD: 0,
        GW: 0, GL: 0, GD: 0,
      };
    });

    played.forEach(m => {
      const p1 = getMatchHomeId(m)!;
      const p2 = getMatchAwayId(m)!;
      if (!rows[p1] || !rows[p2]) return;

      const p1Sets = setsForPlayer(m, p1);
      const p2Sets = setsForPlayer(m, p2);

      // winner por sets ganados (tu regla actual)
      const p1Win = p1Sets.sw > p1Sets.sl;
      const p2Win = p2Sets.sw > p2Sets.sl;

      rows[p1].P += 1;
      rows[p2].P += 1;

      if (p1Win) {
        rows[p1].W += 1; rows[p1].Pts += 3;
        rows[p2].L += 1;
      } else if (p2Win) {
        rows[p2].W += 1; rows[p2].Pts += 3;
        rows[p1].L += 1;
      } else {
        // en tenis no debería ocurrir, pero por seguridad:
        // rows[p1].Pts += 1; rows[p2].Pts += 1;
      }

      rows[p1].SW += p1Sets.sw;
      rows[p1].SL += p1Sets.sl;
      rows[p2].SW += p2Sets.sw;
      rows[p2].SL += p2Sets.sl;

      const p1Games = gamesForPlayer(m, p1, matchSets);
      const p2Games = gamesForPlayer(m, p2, matchSets);

      rows[p1].GW += p1Games.gw;
      rows[p1].GL += p1Games.gl;
      rows[p2].GW += p2Games.gw;
      rows[p2].GL += p2Games.gl;
    });

    Object.values(rows).forEach(r => {
      r.SD = r.SW - r.SL;
      r.GD = r.GW - r.GL;
    });

    // Orden: Pts desc, SD desc, GD desc, Name asc
    const sorted = Object.values(rows).sort((a, b) => {
      if (b.Pts !== a.Pts) return b.Pts - a.Pts;
      if (b.SD !== a.SD) return b.SD - a.SD;
      if (b.GD !== a.GD) return b.GD - a.GD;
      return a.name.localeCompare(b.name);
    });

    return sorted;
  }


  function scoreLine(m: Match, perspectiveId?: string) {
    // 1) Preferred: match_sets rows (new system)
    const sets = matchSets
      .filter(s => s.match_id === m.id)
      .sort((a, b) => a.set_number - b.set_number);

    // If showing from a player's perspective, invert when the player is not home
    const invert = Boolean(perspectiveId && m.home_player_id !== perspectiveId);

    if (sets.length > 0) {
      return sets
        .map(s => (invert ? `${s.p2_games}-${s.p1_games}` : `${s.p1_games}-${s.p2_games}`))
        .join('  ');
    }

    // 2) Fallback: legacy columns on matches table (old system)
    const legacySets: Array<[number | null, number | null]> = [
      [(m as any).set1_home ?? null, (m as any).set1_away ?? null],
      [(m as any).set2_home ?? null, (m as any).set2_away ?? null],
      [(m as any).set3_home ?? null, (m as any).set3_away ?? null],
    ];

    const legacyLine = legacySets
      .filter(([h, a]) => h !== null && a !== null)
      .map(([h, a]) => (invert ? `${a}-${h}` : `${h}-${a}`))
      .join('  ');

    if (legacyLine) return legacyLine;

    // 3) Last resort: show totals (but this should be rare)
    const g1 = Number((m as any).player1_games_won ?? 0);
    const g2 = Number((m as any).player2_games_won ?? 0);
    if (g1 || g2) return `${invert ? g2 : g1}-${invert ? g1 : g2}`;

    return '';
  }


  function homeAwayBadge(match: Match, playerId: string) {
    const isHome = getMatchHomeId(match) === playerId;
    return {
      text: isHome ? 'Local' : 'Visita',
      cls: isHome ? 'bg-green-100 text-green-800' : 'bg-blue-100 text-blue-800'
    };
  }

  function wins(s: any) { return Number(s.wins || s.w || 0); }
  function setRatio(s: any) {
    const sw = Number(s.sets_won || s.sw || 0);
    const sl = Number(s.sets_lost || s.sl || 0);
    const tot = sw + sl;
    return tot === 0 ? 0 : sw / tot;
  }
  function gameRatio(s: any) {
    const gw = Number(s.games_won || s.gw || 0);
    const gl = Number(s.games_lost || s.gl || 0);
    const tot = gw + gl;
    return tot === 0 ? 0 : gw / tot;
  }

  // ganador del partido usando sets del propio match (set1_home/away, set2_..., set3_...)
  function winnerOfMatchBySets(m: any) {
    const sets: Array<[number|null, number|null]> = [
      [m.set1_home ?? null, m.set1_away ?? null],
      [m.set2_home ?? null, m.set2_away ?? null],
      [m.set3_home ?? null, m.set3_away ?? null],
    ];
    let home = 0, away = 0;
    for (const [h, a] of sets) {
      if (h == null || a == null) continue;
      if (h > a) home++; else if (a > h) away++;
    }
    if (home > away) return m.home_player_id;
    if (away > home) return m.away_player_id;
    return null;
  }

  // head-to-head sólo cuando es un empate de 2 jugadores
  function headToHead(aId: string, bId: string, divisionId: string, tournamentId: string, matches: any[]) {
    const pair = matches.filter(m =>
      m.tournament_id === tournamentId &&
      m.division_id === divisionId &&
      ((m.home_player_id === aId && m.away_player_id === bId) ||
      (m.home_player_id === bId && m.away_player_id === aId))
    );
    let aWins = 0, bWins = 0;
    for (const m of pair) {
      const w = winnerOfMatchBySets(m);
      if (w === aId) aWins++;
      else if (w === bId) bWins++;
    }
    if (aWins > bWins) return -1; // a por delante
    if (bWins > aWins) return 1;  // b por delante
    return 0; // sin desempate
  }

  function canEditSchedule(m: Match) {
    if (!currentUser) return false;
    // Invitado: solo lectura, nunca puede editar
    if (currentUser.role === 'guest') return false;

    const isPlayer =
      currentUser.id === m.home_player_id ||
      currentUser.id === (m.away_player_id ?? '');

    const isCreator = currentUser.id === m.created_by;
    const isAdmin = (currentUser as any).role === 'admin';

    const canEditUser = isPlayer || isCreator || isAdmin;
    if (!canEditUser) return false;

    // 👇 aquí permitimos también partidos ya jugados
    const editableStatus =
      m.status === 'pending' ||
      m.status === 'scheduled' ||
      m.status === 'played';

    return editableStatus;
  }


  // Determinístico: para un par (a,b) siempre decide quién es Home en esa división/torneo
  function computeHomeForPair(divisionId: string, tournamentId: string, a: string, b: string) {
    function hash(s: string) {
      let h = 0;
      for (let i = 0; i < s.length; i++) {
        h = ((h << 5) - h) + s.charCodeAt(i);
        h |= 0;
      }
      return Math.abs(h);
    }

    if (!divisionId || !tournamentId || !a || !b) return a;

    const [x, y] = a < b ? [a, b] : [b, a];
    const seed = `${tournamentId}|${divisionId}|${x}|${y}`;
    const h = hash(seed);

    return h % 2 === 0 ? x : y;
  }

  async function fetchAllRows<T>(table: string, selectClause = '*', pageSize = 1000): Promise<T[]> {
    let all: T[] = [];
    let from = 0;

    while (true) {
      const to = from + pageSize - 1;
      const { data, error } = await supabase
        .from(table)
        .select(selectClause)
        .range(from, to);

      if (error) throw error;

      const chunk = (data || []) as T[];
      all = all.concat(chunk);

      if (chunk.length < pageSize) break; // ya no quedan más filas
      from += pageSize;
    }

    return all;
  }

  // Esta es nuestra ÚNICA función para cargar todos los datos.
  const fetchData = async (userId?: string) => {
    setLoading(true);
    setError(null);
    try {
      const promises = [
        supabase.from('tournaments').select('*').order('start_date', { ascending: false }),
        supabase.from('divisions').select('*'),
        supabase.from('profiles').select('*'),
        supabase.from('player_cards').select('*'),
        (async () => ({ data: await fetchAllRows<Match>('matches'), error: null }))(),
        supabase.from('v_standings').select('*'),
        supabase.from('locations').select('*'),
        supabase.from('tournament_registrations').select('*'),
        (async () => ({ data: await fetchAllRows<MatchSet>('match_sets'), error: null }))(),
        supabase.from('historic_players').select('*'),
      ];
      if (userId) {
        promises.push(supabase.from('availability').select('*'));
      }

      const responses = await Promise.all(promises);
      for (const res of responses) if (res.error) throw res.error;

      setTournaments(responses[0].data || []);
      setDivisions(responses[1].data || []);
      setProfiles(responses[2].data || []);
      setPlayerCards((responses[3].data || []) as PlayerCard[]);
      setMatches(responses[4].data || []);
      setStandings(responses[5].data || []);
      setLocations(responses[6].data || []);
      setRegistrations(responses[7].data || []);
      setMatchSets(responses[8].data || []);
      setHistoricPlayers((responses[9].data || []) as any);
      if (userId && responses[10]) {
        setAvailabilitySlots(responses[10].data || []);
      }
    } catch (err: any) {
      setError(`Failed to load data: ${err.message}`);
    } finally {
      // Social events + AV count (always runs, regardless of main data success/failure)
      const todayYMD = (() => {
        const d = new Date();
        const y = d.getFullYear();
        const m = String(d.getMonth()+1).padStart(2,'0');
        const dd = String(d.getDate()).padStart(2,'0');
        return `${y}-${m}-${dd}`; // LOCAL YYYY-MM-DD
      })();
      
      const { data: ev, error: evErr } = await supabase
        .from('social_events')
        .select('*')
        .eq('is_active', true) //cambiar a false para ocultar
        .gte('date', todayYMD)
        .order('date', { ascending: true })
        .limit(5);
      if (!evErr) setSocialEvents(ev || []);

      // Andrea Vivaldi tournament count
      const { data: avRegs } = await supabase
        .from('tournament_registrations')
        .select('profile_id')
        .eq('tournament_id', '2606f3ec-6145-47b0-9536-3e91ac04b02d')
        .eq('status', 'active');
      if (avRegs) {
        setAvTournamentCount(avRegs.length);
        setAvTournamentProfileIds(avRegs.map(r => r.profile_id));
      }

      setLoading(false);
    }
  };
//RSVP: usa rsvp_url con un Google Form o similar. Solo pega el link al crear el evento.
//Ubicación: si quieres mostrar mapa o link, añade venue_url o maps_url (opcional) a la tabla.
//En Supabase: Sube la imagen (ideal: events/2025-11-social.jpg). Recomendado: ancho 1200px, JPG/WebP, <300KB.
//cont.. Copia el Public URL y guárdalo en social_events.image_url.

  // EFECTO 1: Maneja la sesión y el "onboarding"
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      setSession(session ?? null);
      setSessionUser(session?.user ?? null);

      if (event === 'SIGNED_IN' && session?.user) {
        // Completa el alta usando lo que haya (sessionStorage/localStorage/metadata)
        await ensurePendingOnboarding(session.user.id, session.user);
        // Limpia “pending” solo después de persistir
        clearPending();

        // Redirigir a partido en vivo si había un hash pendiente
        try {
          const pendingHash = sessionStorage.getItem('pending_hash');
          if (pendingHash) {
            sessionStorage.removeItem('pending_hash');
            window.location.hash = pendingHash.replace(/^#/, '');
          }
        } catch {}
      }

      if (event === 'SIGNED_OUT') {
        clearPending();
      }
    });
    return () => subscription.unsubscribe();
  }, []);



  // EFECTO 1.5: Hidrata sesión al cargar (útil en pestaña de verificación)
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session ?? null);
      setSessionUser(data.session?.user ?? null);
    }).catch(() => {});
  }, []);

  // EFECTO 2: Sincroniza el currentUser con los datos cargados
  useEffect(() => {
    // Sesión de invitado (anónima): no tiene fila en profiles.
    // Construimos un currentUser sintético de solo lectura con role 'guest'.
    if (sessionUser && (sessionUser as any).is_anonymous) {
      setCurrentUser({
        id: sessionUser.id,
        name: 'Invitado',
        role: 'guest',
        created_at: new Date().toISOString(),
        avatar_url: '/ppc-guest.jpg',
      } as Profile);
      setLoginView(false);
      return;
    }

    if (sessionUser && profiles.length > 0) {
      const userProfile = profiles.find(p => p.id === sessionUser.id);
      setCurrentUser(userProfile || null);
      setLoginView(false);

      // If user exists but has NO registrations in active tournaments → prompt to join.
      // Solo consideramos torneos "unibles": activos, de liga, no calibración
      // (Calibraciones es solo para nuevos; los knockout/copa no aplican).
      // Si no hay ningún torneo unible abierto, no mostramos el modal aunque
      // el jugador no tenga inscripción activa (hay que esperar la nueva temporada).
      if (userProfile && registrations.length > 0) {
        const joinableTournaments = tournaments.filter(t =>
          isRegistrationOpen(t) &&
          t.format === 'league' &&
          !isCalibrationTournamentByName(t.name)
        );
        // Una inscripción en Calibraciones activa también cuenta (si no, el modal
        // le aparecería en cada login a los jugadores nuevos de calibración).
        const activeCalibrationIds = tournaments
          .filter(t => t.status === 'active' && isCalibrationTournamentByName(t.name))
          .map(t => t.id);
        const joinableTournamentIds = [...joinableTournaments.map(t => t.id), ...activeCalibrationIds];
        const hasActiveReg = registrations.some(r =>
          r.profile_id === userProfile.id && joinableTournamentIds.includes(r.tournament_id)
        );
        if (joinableTournaments.length > 0 && !hasActiveReg && !showJoinModal) {
          setShowJoinModal(true);
        }
      }
    } else if (!sessionUser) {
      setCurrentUser(null);
      setLoginView(true);
    }
  }, [sessionUser, profiles]);

  // EFECTO 3: Carga los datos cuando la sesión cambia o al inicio
  useEffect(() => {
    fetchData(session?.user.id);
  }, [session]); 

  // EFECTO 3.5: Persistir estado de navegación en sessionStorage (expira a los 10 min)
  const NAV_STATE_KEY = 'ppc_nav_state';
  const NAV_STATE_TTL_MS = 10 * 60 * 1000; // 10 minutos

  // Guardar estado de navegación cuando cambia
  useEffect(() => {
    // Solo guardar si hay algo seleccionado
    if (!selectedTournament && !selectedDivision && !selectedPlayer && !showBookingPanel && !showBuscarClases && !showMap) {
      try { sessionStorage.removeItem(NAV_STATE_KEY); } catch {}
      return;
    }

    const navState = {
      tournamentId: selectedTournament?.id ?? null,
      divisionId: selectedDivision?.id ?? null,
      playerId: selectedPlayer?.id ?? null,
      showBookingPanel,
      showBuscarClases,
      showMap,
      timestamp: Date.now(),
    };

    try { sessionStorage.setItem(NAV_STATE_KEY, JSON.stringify(navState)); } catch {}
  }, [selectedTournament?.id, selectedDivision?.id, selectedPlayer?.id, showBookingPanel, showBuscarClases, showMap]);

  // Restaurar estado de navegación al cargar datos
  const navRestoredRef = useRef(false);
  useEffect(() => {
    // Solo restaurar una vez, cuando los datos estén disponibles
    if (navRestoredRef.current) return;
    if (tournaments.length === 0 || divisions.length === 0) return;

    try {
      const raw = sessionStorage.getItem(NAV_STATE_KEY);
      if (!raw) return;

      const navState = JSON.parse(raw);
      const elapsed = Date.now() - (navState.timestamp ?? 0);

      // Expirar si pasaron más de 10 minutos
      if (elapsed > NAV_STATE_TTL_MS) {
        sessionStorage.removeItem(NAV_STATE_KEY);
        return;
      }

      navRestoredRef.current = true;

      // Restaurar torneo
      if (navState.tournamentId) {
        const t = tournaments.find(t => t.id === navState.tournamentId);
        if (t) setSelectedTournament(t);
      }

      // Restaurar división
      if (navState.divisionId) {
        const d = divisions.find(d => d.id === navState.divisionId);
        if (d) setSelectedDivision(d);
      }

      // Restaurar jugador
      if (navState.playerId && profiles.length > 0) {
        const p = profiles.find(p => p.id === navState.playerId);
        if (p) setSelectedPlayer(p);
      }

      // Restaurar vistas especiales
      if (navState.showBookingPanel) setShowBookingPanel(true);
      if (navState.showBuscarClases) setShowBuscarClases(true);
      if (navState.showMap) setShowMap(true);

      // Restaurar scroll position después de que React renderice
      const savedScroll = navState.scrollY;
      if (typeof savedScroll === 'number' && savedScroll > 0) {
        // Esperar a que el DOM se actualice con el estado restaurado
        setTimeout(() => window.scrollTo(0, savedScroll), 400);
      }
    } catch {}
  }, [tournaments, divisions, profiles]);

  // Guardar scroll position al ocultar pestaña o cerrar
  useEffect(() => {
    const saveScroll = () => {
      try {
        const raw = sessionStorage.getItem(NAV_STATE_KEY);
        if (raw) {
          const navState = JSON.parse(raw);
          navState.scrollY = window.scrollY;
          navState.timestamp = Date.now();
          sessionStorage.setItem(NAV_STATE_KEY, JSON.stringify(navState));
        }
      } catch {}
    };

    const handleVisChange = () => {
      if (document.visibilityState === 'hidden') {
        saveScroll();
      } else if (document.visibilityState === 'visible') {
        // Restaurar scroll al volver a la pestaña
        try {
          const raw = sessionStorage.getItem(NAV_STATE_KEY);
          if (raw) {
            const navState = JSON.parse(raw);
            const savedScroll = navState.scrollY;
            if (typeof savedScroll === 'number' && savedScroll > 0) {
              setTimeout(() => window.scrollTo(0, savedScroll), 100);
            }
          }
        } catch {}
      }
    };

    document.addEventListener('visibilitychange', handleVisChange);
    window.addEventListener('beforeunload', saveScroll);

    return () => {
      document.removeEventListener('visibilitychange', handleVisChange);
      window.removeEventListener('beforeunload', saveScroll);
    };
  }, []);

  // EFECTO HASH ROUTING: Detecta navegación a /#live/match/:id o /#division/:id
  useEffect(() => {
    function handleHashChange() {
      const hash = window.location.hash.replace(/^#\/?/, '');

      // Live match route
      const liveMatch = hash.match(/^live\/match\/([a-f0-9-]+)$/i);
      if (liveMatch) {
        if (!session) {
          try { sessionStorage.setItem('pending_hash', window.location.hash); } catch {}
        }
        setLiveMatchId(liveMatch[1]);
        return;
      }

      // Overlay route (for OBS Browser Source)
      const overlayMatch = hash.match(/^overlay\/match\/([a-f0-9-]+)(?:\?(.*))?$/i);
      if (overlayMatch) {
        setOverlayMatchId(overlayMatch[1]);
        const params = new URLSearchParams(overlayMatch[2] || '');
        setOverlayTheme(params.get('theme') || 'auto');
        return;
      }
      // Overlay latest (auto-detects featured match)
      const overlayLatest = hash.match(/^overlay\/latest(?:\?(.*))?$/i);
      if (overlayLatest) {
        setOverlayMatchId('latest');
        const params = new URLSearchParams(overlayLatest[1] || '');
        setOverlayTheme(params.get('theme') || 'auto');
        return;
      }
      setOverlayMatchId(null);

      // Finals preview route
      if (hash === 'finals-preview') {
        setShowFinalsPreview(true);
        setShowGoatPage(false);
        return;
      } else {
        setShowFinalsPreview(false);
      }

      // GOAT registration route
      if (hash === 'registro-1-punto') {
        setShowGoatPage(true);
        return;
      } else {
        setShowGoatPage(false);
      }

      // Forest Cup registration route
      if (hash === 'forest-cup-registro') {
        setShowForestCupPage(true);
        return;
      } else {
        setShowForestCupPage(false);
      }

      // Division route (from push notifications)
      const divRoute = hash.match(/^division\/([a-f0-9-]+)$/i);
      if (divRoute) {
        const divId = divRoute[1];
        const div = divisions.find(d => d.id === divId);
        if (div) {
          const tournament = tournaments.find(t => t.id === div.tournament_id);
          if (tournament) setSelectedTournament(tournament);
          setSelectedDivision(div);
          // Clear the hash so it doesn't persist on refresh
          window.location.hash = '';
        }
        return;
      }

      setLiveMatchId(null);
    }

    window.addEventListener('hashchange', handleHashChange);
    // Also handle on mount (e.g., opened from notification)
    handleHashChange();
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [session, divisions, tournaments]);

  useEffect(() => {
    if (!selectedDivision || !selectedTournament) return;

    // 1) Realtime: INSERT/UPDATE en 'matches' de esta división
    const channel = supabase
      .channel(`pending-matches-${selectedDivision.id}`)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'matches',
        filter: `division_id=eq.${selectedDivision.id}`,
      }, (payload) => {
        const m = payload.new as Match;
        if (m.status === 'pending' && !seenPendingIdsRef.current.has(m.id)) {
          seenPendingIdsRef.current.add(m.id);
          pushNotif(formatPendingShare(m), m.id);
        }
      })
      .on('postgres_changes', {
        event: 'UPDATE',
        schema: 'public',
        table: 'matches',
        filter: `division_id=eq.${selectedDivision.id}`,
      }, (payload) => {
        const m = payload.new as Match;
        if (m.status === 'pending' && !seenPendingIdsRef.current.has(m.id)) {
          seenPendingIdsRef.current.add(m.id);
          pushNotif(formatPendingShare(m), m.id);
        }
      })
      .subscribe();

    // 2) Siembra inicial: pendings ya existentes en mi división/torneo
    const pendingNow = matches.filter(m =>
      m.tournament_id === selectedTournament.id &&
      m.division_id === selectedDivision.id &&
      m.status === 'pending'
    );
    pendingNow.forEach(m => {
      if (!seenPendingIdsRef.current.has(m.id)) {
        seenPendingIdsRef.current.add(m.id);
        pushNotif(formatPendingShare(m), m.id);
      }
    });

    return () => { supabase.removeChannel(channel); };
    // Nota: dependencias por id, no por objetos completos
  }, [selectedDivision?.id, selectedTournament?.id]);

  // --- Datos de reservas automáticas Better ---
  useEffect(() => {
    if (!session?.user?.id) return;

    const loadBookingData = async () => {
      try {
        const [adminsRes, accountsRes, requestsRes, sharedRes] = await Promise.all([
          supabase.from('booking_admins').select('id, profile_id, created_at'),
          supabase
            .from('booking_accounts')
            .select('id,label,env_username_key,env_password_key,owner_profile_id,is_active,created_at')
            .order('label', { ascending: true }),
          supabase
            .from('court_booking_requests')
            .select('*')
            .order('target_date', { ascending: true })
            .order('target_start_time', { ascending: true }),
          // Cuentas de Better compartidas con el usuario actual (ej. Vicho usa la de Dominga).
          supabase
            .from('booking_account_users')
            .select('booking_account_id'),
        ]);

        if (adminsRes.error) throw adminsRes.error;
        if (accountsRes.error) throw accountsRes.error;
        if (requestsRes.error) throw requestsRes.error;
        // sharedRes puede fallar silenciosamente si la tabla no existe todavía en algún entorno.

        const adminsData = (adminsRes.data ?? []) as BookingAdmin[];
        const accountsData = (accountsRes.data ?? []) as BookingAccount[];
        const requestsData = (requestsRes.data ?? []) as CourtBookingRequest[];
        // IDs de cuentas compartidas conmigo (RLS ya filtra por mi profile_id).
        const sharedAccountIds = new Set(
          (sharedRes?.data ?? []).map((r: { booking_account_id: string }) => String(r.booking_account_id))
        );

        const currentUid = session?.user?.id ?? null;
        const currentIsAdmin =
          !!currentUid &&
          adminsData.some(a => String(a.profile_id) === String(currentUid));

        const visibleAccounts = currentIsAdmin
          ? accountsData
          : accountsData.filter(
              acc =>
                String(acc.owner_profile_id) === String(currentUid) ||
                sharedAccountIds.has(String(acc.id))
            );

        // IMPORTANTE: usa los *mismos* setters que ya tienes en el componente
        setBookingAdmins(adminsData);
        setBookingAccounts(visibleAccounts);
        setCourtRequests(requestsData);

        // Fetch upcoming Better bookings
        try {
          const { data: bookingsData } = await supabase
            .from('better_bookings')
            .select('*')
            .gte('starts_at', new Date().toISOString())
            .order('starts_at', { ascending: true });
          setBetterBookings(bookingsData || []);
        } catch (e) {
          console.error('loadBetterBookings error:', e);
        }

        // Fetch court availability stats
        try {
          const { data: rawStats, error: statsErr } = await supabase
            .from('court_availability_stats')
            .select('day_of_week, court_number, was_available');
          if (statsErr) {
            console.error('loadCourtStats RLS error:', statsErr);
          } else if (rawStats && rawStats.length > 0) {
            const map: Record<string, { total: number; available: number }> = {};
            for (const r of rawStats) {
              const key = `${r.day_of_week}-${r.court_number}`;
              if (!map[key]) map[key] = { total: 0, available: 0 };
              map[key].total++;
              if (r.was_available) map[key].available++;
            }
            const computed = Object.entries(map).map(([key, v]) => {
              const [dow, cn] = key.split('-').map(Number);
              return { day_of_week: dow, court_number: cn, pct: Math.round(100 * v.available / v.total) };
            });
            setCourtStats(computed);
          }
        } catch (e) {
          console.error('loadCourtStats error:', e);
        }
      } catch (err) {
        console.error('loadBookingData error:', err);
      }
    };

    loadBookingData();

    // Cargar créditos de cuentas Better
    const loadCredits = async () => {
      try {
        const { data, error } = await supabase
          .from('booking_account_credits')
          .select('account_label, credits_available, updated_at, booking_cost_highbury, booking_cost_rosemary');
        if (error) throw error;
        const map: Record<string, { credits: number; updatedAt: string; costHighbury: number | null; costRosemary: number | null }> = {};
        (data || []).forEach((row: any) => {
          map[row.account_label] = {
            credits: row.credits_available,
            updatedAt: row.updated_at,
            costHighbury: row.booking_cost_highbury ?? null,
            costRosemary: row.booking_cost_rosemary ?? null,
          };
        });
        setAccountCredits(map);
      } catch (err) {
        console.error('loadCredits error:', err);
      }
    };
    loadCredits();

  console.log('admins:', bookingAdmins?.length, bookingAdmins?.slice?.(0,3));
  console.log('accounts:', bookingAccounts?.length, bookingAccounts?.slice?.(0,3));
  console.log('requests:', courtRequests?.length, courtRequests?.slice?.(0,3));
  console.log('isBookingAdmin?', isBookingAdmin, 'currentUser:', currentUser?.id);
  }, [session?.user?.id, currentUser?.id, currentUser?.role]);

  const uid: string | null = currentUser?.id ? String(currentUser.id) : null;
  const role: string = currentUser?.role ?? 'user';

  // Invitado de solo lectura (sesión anónima). No puede escribir nada.
  const isGuest: boolean = currentUser?.role === 'guest';

  const isBookingAdmin: boolean =
    uid !== null &&
    !isGuest &&
    (bookingAdmins?.some?.(a => String(a.profile_id) === uid) === true);

  // Organizador: lo decide la BD (admin o tabla organizers). Ante error, sin acceso.
  const [isOrganizer, setIsOrganizer] = useState(false);
  useEffect(() => {
    setIsOrganizer(false);
    if (!uid || isGuest) return;
    let cancelled = false;
    supabase.rpc('is_organizer').then(({ data, error }) => {
      if (!cancelled) setIsOrganizer(!error && data === true);
    });
    return () => { cancelled = true; };
  }, [uid, isGuest]);

  // Recarga ligera tras un cambio del panel (sin pantalla de carga, no se pierde la vista).
  const reloadOrganizerData = async () => {
    await fetchTournamentsAndDivisions();
    const [regs, allMatches] = await Promise.all([
      supabase.from('tournament_registrations').select('*'),
      fetchAllRows<Match>('matches'),
    ]);
    if (regs.error) throw regs.error;
    setRegistrations(regs.data as Registration[]);
    setMatches(allMatches);
  };

  // Dashboard access: admin, organizer, hardcoded IDs, or captain of any division in an active tournament
  const canSeeDashboard: boolean =
    isOrganizer ||
    currentUser?.role === 'admin' ||
    DASHBOARD_ALLOWED_IDS.includes(currentUser?.id ?? '') ||
    divisions.some(d => d.captain_profile_id === currentUser?.id &&
      tournaments.some(t => t.id === d.tournament_id && t.status === 'active')
    );

  // On desktop (lg+), offset main content when nav is open
  // Applied via a class on <body> to avoid touching every view
  useEffect(() => {
    if (showNavMenu && currentUser) {
      document.body.classList.add('nav-open');
    } else {
      document.body.classList.remove('nav-open');
    }
    return () => document.body.classList.remove('nav-open');
  }, [showNavMenu, currentUser]);

  // bookingAccounts ya viene filtrado en loadBookingData (owner + cuentas compartidas
  // vía booking_account_users). No re-filtramos por owner aquí para no excluir las
  // cuentas compartidas (ej. Vicho usando la cuenta de Dominga).
  const visibleBookingAccounts: BookingAccount[] = bookingAccounts;

  // ¿Puede el usuario GESTIONAR (crear/editar/cancelar/eliminar) esta cuenta de Better?
  // True para: admin, el owner, o quien tenga acceso compartido. Como visibleBookingAccounts
  // ya incluye owner + compartidas (y todas si es admin), basta con que la cuenta esté ahí.
  // Esto permite que Vicho cancele/edite reservas de la cuenta de Dominga, igual que crear.
  const canManageBookingAccount = (accountId?: string | null): boolean => {
    if (!accountId) return false;
    if (isBookingAdmin) return true;
    return visibleBookingAccounts.some(a => a.id === accountId);
  };

  // Bloques horarios disponibles en Better (dinámico según venue)
  const betterTimeSlots: { value: string; label: string }[] = (() => {
    if (newBooking.activity_slug === 'open-water-swimming') {
      // Swimming: slots cada 10 min, de 07:00 a 19:30
      const slots: { value: string; label: string }[] = [];
      for (let h = 7; h <= 19; h++) {
        const startMinutes = h === 7 ? [0, 10, 20, 30, 40, 50] :
                             h === 19 ? [0, 10, 20, 30] :
                             [0, 10, 20, 30, 40, 50];
        for (const m of startMinutes) {
          const endH = m + 60 >= 60 ? h + 1 : h;
          const endM = (m + 60) % 60;
          const pad = (n: number) => String(n).padStart(2, '0');
          slots.push({
            value: `${pad(h)}:${pad(m)}`,
            label: `${pad(h)}:${pad(m)}–${pad(endH)}:${pad(endM)}`,
          });
        }
      }
      return slots;
    }
    // Tennis: bloques de 1h. El rango depende del venue:
    // - Islington Indoor: inicio 07:00 a 22:00 (último bloque 22:00–23:00).
    // - Islington Outdoor: inicio 07:00 a 21:00 (último bloque 21:00–22:00).
    // - Highbury / Rosemary: inicio 08:00 a 20:00 (último bloque 20:00–21:00).
    const _slug = newBooking.activity_slug;
    const isIndoor = _slug === BOOKING_VENUES.indoor.activity_slug;
    const isOutdoor = _slug === BOOKING_VENUES.outdoor.activity_slug;
    const firstStartHour = (isIndoor || isOutdoor) ? 7 : 8;
    const lastStartHour = isIndoor ? 22 : isOutdoor ? 21 : 20;
    const pad = (n: number) => String(n).padStart(2, '0');
    return Array.from(
      { length: lastStartHour - firstStartHour + 1 },
      (_, i) => {
        const startH = firstStartHour + i;
        const endH = startH + 1;
        return {
          value: `${pad(startH)}:00`,
          label: `${pad(startH)}:00–${pad(endH)}:00`,
        };
      }
    );
  })();

  const ACTIVE_STATES = ['PENDING','SEARCHING','QUEUED','CREATED'];

  const activeRequests = courtRequests.filter(
    (r) => r.is_active && r.status && ACTIVE_STATES.includes(r.status)
  );
  const historicalRequests = courtRequests.filter(
    (r) => !r.is_active || !r.status || !ACTIVE_STATES.includes(r.status)
  );

  const myActiveRequests = activeRequests.filter(r => r.profile_id === currentUser?.id);
  const myHistoricalRequests = historicalRequests.filter(r => r.profile_id === currentUser?.id);

  const visibleActiveRequests = isBookingAdmin ? activeRequests : myActiveRequests;
  const visibleHistoricalRequests = isBookingAdmin ? historicalRequests : myHistoricalRequests;

  const sortedHistoricalRequests = [...visibleHistoricalRequests].sort((a, b) => {
    const aDateTime = `${a.target_date || ''}T${a.target_start_time || '00:00:00'}`;
    const bDateTime = `${b.target_date || ''}T${b.target_start_time || '00:00:00'}`;

    if (bDateTime !== aDateTime) {
      return bDateTime.localeCompare(aDateTime);
    }

    return (b.updated_at || '').localeCompare(a.updated_at || '');
  });

  const filteredHistoricalRequests = sortedHistoricalRequests.filter(req => {
    // Player filter
    if (bookingHistoryPlayerFilter === 'mine') {
      if (req.profile_id !== currentUser?.id) return false;
    } else if (bookingHistoryPlayerFilter !== 'all') {
      if (req.better_account_id !== bookingHistoryPlayerFilter) return false;
    }
    if (bookingHistoryStatusFilter === 'all') return true;
    return (req.status || '') === bookingHistoryStatusFilter;
  });

  const limitedHistoricalRequests =
    bookingHistoryLimit === 'all'
      ? filteredHistoricalRequests
      : filteredHistoricalRequests.slice(0, Number(bookingHistoryLimit));

  useEffect(() => {
    if (visibleBookingAccounts.length === 0) return;

    // La cuenta PROPIA del usuario (donde es owner y está activa) tiene prioridad.
    const myAccount = bookingAccounts.find(
      a => a.owner_profile_id === currentUser?.id && a.is_active !== false
    );

    const stillVisible = visibleBookingAccounts.some(
      acc => acc.id === newBooking.better_account_id
    );

    // Si el usuario NO eligió manualmente, SIEMPRE preferir su cuenta propia.
    // Esto corrige el bug: el default temprano (antes de que cargue currentUser)
    // ponía la primera cuenta alfabética (Dominga) y, como era visible, nunca se
    // corregía a la propia (Javier) cuando currentUser terminaba de cargar.
    if (!bookingAccountChosenManually.current && myAccount) {
      if (newBooking.better_account_id !== myAccount.id) {
        setNewBooking(prev => ({ ...prev, better_account_id: myAccount.id }));
      }
      return;
    }

    // Si no hay cuenta propia (ej. admin sin cuenta): elegir default si falta o no es visible.
    if (!newBooking.better_account_id || !stillVisible) {
      const defaultId = myAccount?.id ?? visibleBookingAccounts[0].id;
      if (defaultId !== newBooking.better_account_id) {
        setNewBooking(prev => ({ ...prev, better_account_id: defaultId }));
      }
    }
  }, [visibleBookingAccounts, newBooking.better_account_id, currentUser?.id, bookingAccounts]);

  const formatTimeRange = (req: CourtBookingRequest) => {
    const start = req.target_start_time?.slice(0, 5) ?? '';
    const end = req.target_end_time?.slice(0, 5) ?? '';
    return `${start}–${end}`;
  };

  const shortCourt = (name?: string | null) => {
    if (!name) return null;
    const num = /(\d+)/.exec(name);
    const n = num ? num[1] : null;
    // Preservar la distinción Indoor/Outdoor (Islington tiene ambas, muy distintas).
    const lower = name.toLowerCase();
    if (lower.includes('indoor')) return n ? `Indoor ${n}` : name;
    if (lower.includes('outdoor')) return n ? `Outdoor ${n}` : name;
    return n ?? name;
  };

  const joinCourtsShort = (
    c1?: string | null,
    c2?: string | null,
    c3?: string | null
  ) => {
    const parts = [shortCourt(c1), shortCourt(c2), shortCourt(c3)].filter(Boolean) as string[];
    return parts.length ? parts.join(', ') : '—';
  };

  const shortStatus = (s?: string | null) => {
    switch (s) {
      case 'SEARCHING': return 'Searching';
      case 'PENDING':   return 'Pending';
      case 'CREATED':   return 'Created';
      case 'BOOKED':    return 'Reservado';
      case 'CANCELLED': return 'Cancelado';
      case 'EXPIRED':   return 'Expirado';
      case 'CLOSED':    return 'Cerrado';
      default:          return s || '—';
    }
  }; 

  async function reloadCourtRequests() {
    const { data, error } = await supabase
      .from('court_booking_requests')
      .select('*')
      .order('target_date', { ascending: true })
      .order('target_start_time', { ascending: true });
    if (error) {
      console.error('Error reloading court_booking_requests', error);
      return;
    }
    setCourtRequests((data as CourtBookingRequest[]) || []);
  }

  async function handleCancelBetterBooking(booking: { id: string; better_booking_id: number; booking_account_id: string }) {
    if (!confirm('¿Seguro que quieres cancelar esta reserva? Se liberará la cancha en Better.')) return;

    setCancellingBookingId(booking.id);
    try {
      const token = (await supabase.auth.getSession()).data.session?.access_token;
      const resp = await fetch('/api/cancel-booking', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({
          booking_id: booking.id,
          better_booking_id: booking.better_booking_id,
          booking_account_id: booking.booking_account_id,
        }),
      });

      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        alert(`Error al cancelar: ${err.error || resp.statusText}`);
        return;
      }

      // Remove from local state
      setBetterBookings(prev => prev.filter(b => b.id !== booking.id));
    } catch (err: any) {
      alert(`Error: ${err?.message || 'Desconocido'}`);
    } finally {
      setCancellingBookingId(null);
    }
  }

  async function handleCreateBooking(e: React.FormEvent) {
    e.preventDefault();
    setBookingError(null);

    if (!currentUser) {
      setBookingError('Debes iniciar sesión para crear una reserva automática.');
      return;
    }
    if (!isBookingAdmin && visibleBookingAccounts.length === 0) {
      setBookingError('No tienes una cuenta Better disponible para crear reservas automáticas.');
      return;
    }

    const selectedBookingAccount = visibleBookingAccounts.find(
      acc => acc.id === newBooking.better_account_id
    );

    if (!isBookingAdmin && !selectedBookingAccount) {
      setBookingError('La cuenta Better seleccionada no te pertenece.');
      return;
    }
    if (!newBooking.better_account_id) {
      setBookingError('Selecciona una cuenta Better.');
      return;
    }
    if (!newBooking.target_date) {
      setBookingError('Selecciona la fecha en que quieres jugar.');
      return;
    }
    if (!newBooking.preferred_court_name_1 && selectedBookingVenue.key !== 'swimming') {
      setBookingError('Selecciona al menos una cancha preferida.');
      return;
    }

    // BLOQUEO DURO: no permitir preferencias que se solapen con otra cuenta para el
    // mismo día/hora/venue (nos trae problemas al reservar). Se compara por número de
    // cancha. Swimming no aplica (no hay competencia por cancha). Al editar, se ignora
    // la propia request. No aplica entre requests de la MISMA cuenta de Better.
    if (selectedBookingVenue.key !== 'swimming') {
      const courtNumVal = (s?: string | null): string | null => {
        if (!s) return null;
        const m = /(\d+)/.exec(s);
        return m ? m[1] : null;
      };
      const myNums = [
        newBooking.preferred_court_name_1,
        newBooking.preferred_court_name_2,
        newBooking.preferred_court_name_3,
      ].map(courtNumVal).filter(Boolean) as string[];

      const othersNums = new Set<string>();
      activeRequests
        .filter(r =>
          r.id !== editingRequestId &&
          r.target_date === newBooking.target_date &&
          r.venue_slug === newBooking.venue_slug &&
          r.activity_slug === newBooking.activity_slug &&
          String(r.target_start_time).slice(0, 5) === newBooking.start_time &&
          r.better_account_id !== newBooking.better_account_id
        )
        .forEach(r => {
          [r.preferred_court_name_1, r.preferred_court_name_2, r.preferred_court_name_3]
            .forEach(c => { const n = courtNumVal(c); if (n) othersNums.add(n); });
        });

      const clash = myNums.filter(n => othersNums.has(n));
      if (clash.length > 0) {
        setBookingError(
          `No puedes elegir una cancha ya reservada por otra cuenta para ese día/hora ` +
          `(Court ${clash.join(', ')}). Elige canchas distintas.`
        );
        return;
      }
    }

    try {
      setSavingBooking(true);

      // target_date 'YYYY-MM-DD'
      const targetDateStr = newBooking.target_date;
      const startHHMM = newBooking.start_time; // '19:00'
      const [hStr, mStr] = startHHMM.split(':');
      const h = parseInt(hStr, 10);
      const endH = h + 1;
      const endHHMM = `${endH.toString().padStart(2, '0')}:${mStr}`;

      // target_start_time / end_time en formato 'HH:MM:SS'
      const target_start_time = `${startHHMM}:00`;
      const target_end_time = `${endHHMM}:00`;

      // search_start_date = target_date - 7 días (en fecha local, sin UTC para evitar desfase BST)
      const [yy, mm, dd] = targetDateStr.split('-').map(n => parseInt(n, 10));
      const baseDate = new Date(yy, mm - 1, dd);
      baseDate.setDate(baseDate.getDate() - 7);

      const search_start_date = [
        baseDate.getFullYear(),
        String(baseDate.getMonth() + 1).padStart(2, '0'),
        String(baseDate.getDate()).padStart(2, '0'),
      ].join('-');

      const bookingVenueCfg = getBookingVenueConfig(newBooking.activity_slug);

      const normCourt = (s?: string | null) => {
        if (!s) return null;

        const t = s.trim();
        if (!t) return null;

        const match = t.match(/^Court\s*(\d+)$/i);
        if (match) {
          const courtNum = match[1];
          const found = bookingVenueCfg.courtOptions.find(
            c => c.short.toLowerCase() === `court ${courtNum}`.toLowerCase()
          );
          return found?.full ?? t;
        }

        return t;
      };

      const insertPayload = {
        profile_id: currentUser.id,
        better_account_id:
          newBooking.better_account_id && newBooking.better_account_id.trim() !== ''
            ? newBooking.better_account_id
            : null,
        venue_slug: newBooking.venue_slug,
        activity_slug: newBooking.activity_slug,
        target_date: targetDateStr,
        target_start_time,
        target_end_time,
        search_start_date,
        search_window_start_time: '21:00:00',
        search_window_end_time: '23:00:00',
        preferred_court_name_1: normCourt(newBooking.preferred_court_name_1),
        preferred_court_name_2: normCourt(newBooking.preferred_court_name_2),
        preferred_court_name_3: normCourt(newBooking.preferred_court_name_3),
        status: 'PENDING',
        booked_court_name: null,
        booked_slot_start: null,
        booked_slot_end: null,
        last_run_at: null,
        attempt_count: 0,
        last_error: null,
        is_active: true,
      };

      const { error } = await supabase
        .from('court_booking_requests')
        .insert(insertPayload)
        .single();

      if (error) {
        console.error('Error inserting court_booking_request', error);
        setBookingError(error.message || 'Error creando la reserva.');
        return;
      }

      // refrescamos lista
      await reloadCourtRequests();

      // reseteamos solo la hora (dejamos fecha, cuenta, venue, canchas)
      setNewBooking((prev) => ({
        ...prev,
        start_time: (() => {
          // Auto-advance to next hour if same date
          const [hStr] = prev.start_time.split(':');
          const nextH = parseInt(hStr, 10) + 1;
          if (nextH <= 20) return `${nextH.toString().padStart(2, '0')}:00`;
          return prev.start_time;
        })(),
      }));

      alert('Reserva automática creada correctamente.');
    } catch (err: any) {
      console.error(err);
      setBookingError(err.message || String(err));
    } finally {
      setSavingBooking(false);
    }
  }

  async function handleCancelBooking(req: CourtBookingRequest) {
    // Puede cancelar: admin, el creador, o quien gestione la cuenta de Better de la
    // request (owner o acceso compartido, ej. Vicho con la cuenta de Dominga).
    const canManage =
      isBookingAdmin ||
      currentUser?.id === req.profile_id ||
      canManageBookingAccount(req.better_account_id);
    if (!canManage) {
      alert('Solo el creador, quien usa la cuenta, o un admin puede cancelar esta reserva.');
      return;
    }
    if (!window.confirm('¿Seguro que quieres cancelar esta reserva automática?')) {
      return;
    }

    try {
      const { error } = await supabase
        .from('court_booking_requests')
        .update({ is_active: false, status: 'CANCELLED' })
        .eq('id', req.id);
      if (error) {
        console.error('Error cancelling court_booking_request', error);
        alert(error.message || 'No se pudo cancelar la reserva.');
        return;
      }

      await reloadCourtRequests();
      alert('Reserva cancelada.');
    } catch (err: any) {
      console.error(err);
      alert(err.message || String(err));
    }
  }


  // Load all initial data from Supabase
  const loadInitialData = async (userId: string) => {
    try {
      setLoading(true);
      setError(null);
      
      // Fetch all required data
      const [tournamentsRes, divisionsRes, locationsRes, profilesRes, playerCardsRes,
        registrationsRes, matchesRes, standingsRes, matchSetsRes, historicPlayersRes, availabilityRes] =
        await Promise.all([
          supabase.from('tournaments').select('*').order('start_date', { ascending: false }),
          supabase.from('divisions').select('*'),
          supabase.from('locations').select('*'),
          supabase.from('profiles').select('*'),
          supabase.from('player_cards').select('*'),
          supabase.from('tournament_registrations').select('*'),
          (async () => ({ data: await fetchAllRows<Match>('matches'), error: null }))(),
          supabase.from('v_standings').select('*'),
          (async () => ({ data: await fetchAllRows<MatchSet>('match_sets'), error: null }))(),
          supabase.from('historic_players').select('*'),
          supabase.from('availability').select('*')
        ]);

      // Handle errors
      if (tournamentsRes.error) throw tournamentsRes.error;
      if (divisionsRes.error) throw divisionsRes.error;
      if (locationsRes.error) throw locationsRes.error;
      if (profilesRes.error) throw profilesRes.error;
      if (playerCardsRes.error) throw playerCardsRes.error;
      if (registrationsRes.error) throw registrationsRes.error;
      if (matchesRes.error) throw matchesRes.error;
      if (standingsRes.error) throw standingsRes.error;
      if (matchSetsRes.error) throw matchSetsRes.error;
      if (historicPlayersRes.error) throw historicPlayersRes.error;
      if (availabilityRes.error) throw availabilityRes.error;

      // Set state
      setTournaments(tournamentsRes.data as Tournament[]);
      setDivisions(divisionsRes.data as Division[]);
      setLocations(locationsRes.data as Location[]);
      setProfiles(profilesRes.data as Profile[]);
      setPlayerCards((playerCardsRes.data || []) as PlayerCard[]);
      setRegistrations(registrationsRes.data as Registration[]);
      setMatches(matchesRes.data as Match[]);
      setStandings(standingsRes.data as Standings[]);
      setMatchSets(matchSetsRes.data || []);
      setHistoricPlayers((historicPlayersRes.data || []) as any);
      setAvailabilitySlots(availabilityRes.data as AvailabilitySlot[]);
      
      // Set current user
      const user = profilesRes.data.find(p => p.id === userId);
      setCurrentUser(user || null);
      
      console.log('Data loaded successfully', {
        tournaments: tournamentsRes.data.length,
        divisions: divisionsRes.data.length,
        locations: locationsRes.data.length,
        profiles: profilesRes.data.length,
        currentUser: user?.name
      });
    } catch (err: any) {
      setError(err.message);
      console.error('Error loading ', err);
    } finally {
      setLoading(false);
    }
  };

  // Keep newMatch.division and newMatch.tournament in sync with current view
  useEffect(() => {
    if (selectedDivision) {
      setNewMatch(prev => ({ ...prev, division: selectedDivision.name }));
    }
    if (selectedTournament) {
      setNewMatch(prev => ({ ...prev, tournament: selectedTournament.name }));
    }
    // Reset cross-division mode al cambiar de división/torneo
    setCrossDivisionMode(false);
    setCrossDivisionSearch('');
  }, [selectedDivision, selectedTournament]);

  useEffect(() => {
    setPlayerProfileTab(pendingProfileTabRef.current ?? 'overview');
    pendingProfileTabRef.current = null;
    setEditingPlayerCard(false);
    setPlayerCardSaveMessage('');
    window.scrollTo({ top: 0, behavior: 'smooth' }); //cambiar a window.scrollTo(0, 0); para quitar animación
  }, [selectedPlayer?.id]);

  // Scroll al formulario "Programar un Partido" cuando se viene desde el perfil
  useEffect(() => {
    if (scrollToScheduleForm && !selectedPlayer && scheduleFormRef.current) {
      setTimeout(() => {
        scheduleFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        setScrollToScheduleForm(false);
      }, 150);
    }
  }, [scrollToScheduleForm, selectedPlayer]);

  useEffect(() => {
    if (!selectedPlayer) {
      setSelectedPlayerAvailability([]);
      setSelectedPlayerAreas([]);
      return;
    }

    (async () => {
      const { data: av, error: avErr } = await supabase
        .from('availability')
        .select('*')
        .eq('profile_id', selectedPlayer.id);

      if (!avErr) {
        setSelectedPlayerAvailability((av || []) as AvailabilitySlot[]);
      }

      const { data: pls, error: plsErr } = await supabase
        .from('profile_locations')
        .select('location_id')
        .eq('profile_id', selectedPlayer.id);

      if (!plsErr && pls) {
        const names = pls
          .map((pl: any) => locations.find(l => l.id === pl.location_id)?.name)
          .filter((n): n is string => Boolean(n));

        setSelectedPlayerAreas(names);
      } else {
        setSelectedPlayerAreas([]);
      }
    })();
  }, [selectedPlayer?.id, locations]);

  useEffect(() => {
    let lastFetchTime = Date.now();

    const handleVisibilityChange = () => {
      // Si la pestaña vuelve a estar visible y ha pasado más de 5 minutos desde la última carga
      if (document.visibilityState === 'visible' && Date.now() - lastFetchTime > 300000) {
        console.log("Tab is visible after a while, refreshing data...");
        if (session?.user) {
          fetchData(session.user.id);
          lastFetchTime = Date.now(); // Actualizamos el tiempo de la última carga
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [session]); // Depende de la sesión para tener el ID de usuario disponible


  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();

    if (registrationStep === 1) {
      if (!newUser.name || !newUser.email) return alert('Por favor completa nombre y email.');
      setRegistrationStep(2);
      return;
    }
    if (registrationStep === 2) {
      if (!newUser.profilePic) return alert('Por favor sube una foto de perfil.');
      setRegistrationStep(3);
      return;
    }

    if (registrationStep === 3) {
      setLoading(true);
      try {
        const { name, email, password, profilePic, locations, availability } = newUser;
        const tournamentId = pickedTournamentId;
        const divisionId = pickedDivisionId;

        if (!tournamentId || !divisionId || !password) {
          throw new Error('Por favor selecciona un torneo, división e ingresa una contraseña.');
        }

        if (password.length < 6) {
          throw new Error('La contraseña debe tener al menos 6 caracteres.');
        }

        if (password !== confirmPassword) {
          throw new Error('Las contraseñas no coinciden.');
        }

        // Sanitize name: trim + remove problematic chars for JSON metadata
        const safeName = name.trim().replace(/[""]/g, '"');

        savePending({
          name: safeName,
          email: newUser.email,
          profilePic: newUser.profilePic || undefined,
          locations: newUser.locations || [],
          // @ts-ignore
          availability: newUser.availability || {},
          // @ts-ignore
          tournament_id: pickedTournamentId,
          // @ts-ignore
          division_id: pickedDivisionId,
          postal_code: newUser.postal_code || undefined,
        });


        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password: password,
          options: {
            emailRedirectTo: window.location.origin,
            data: {
              name: safeName,
              onboarding_hint: {
                tournament_id: tournamentId,
                division_id: divisionId,
                locations: (locations || []).slice(0, 9),
                has_pic: Boolean(profilePic),
                has_av: Object.keys(availability || {}).length > 0
              }
            }
          }
        });


        if (error) throw error;

        // Upload photo to Supabase Storage immediately (before email verification)
        // This ensures the photo isn't lost if user verifies in a different browser/tab
        if (profilePic && data?.user?.id) {
          try {
            const file = dataURLtoFile(profilePic, `pending_${data.user.id}.jpg`);
            await supabase.storage
              .from('avatars')
              .upload(`pending_${data.user.id}.jpg`, file, { upsert: true });
          } catch (uploadErr) {
            console.warn('Pre-upload avatar failed (non-blocking):', uploadErr);
          }
        }
        
        track('act_register');
        alert('¡Registro exitoso! Revisa tu email para verificar la cuenta y luego inicia sesión.');
        setLoginView(true);
        setRegistrationStep(1);
        setConfirmPassword('');
        setNewUser({ name: '', email: '', password: '', profilePic: '', locations: [], availability: {}, tournaments: [], division: '', postal_code: '' });
        setPickedTournamentId('');
        setPickedDivisionId('');

      } catch (err: any) {
        console.error("Registration failed:", err);
        alert(`Registration failed: ${err.message}`);
        clearPending();
      } finally {
        setLoading(false);
      }
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null); // Limpiamos errores previos
    
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: newUser.email,
        password: newUser.password
      });
      
      if (error) throw error;
      
      // El useEffect [session, profiles] se encargará de ocultar la vista de login.
      // Ya no necesitamos setLoginView(false) aquí.
      
      // Limpiamos solo los campos de login del formulario.
      setNewUser(prev => ({ ...prev, email: '', password: '' }));

    } catch (err: any) {
      setError(`Login failed: ${err.message}`);
      alert('Credenciales inválidas. Intenta de nuevo.');
      console.error('Login error:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin,
        },
      });
      if (error) throw error;
    } catch (err: any) {
      alert(`Error al iniciar sesión con Google: ${err.message}`);
    }
  };

  const handleGuestLogin = async () => {
    setGuestLoading(true);
    try {
      const { error } = await supabase.auth.signInAnonymously();
      if (error) throw error;
      // La sesión anónima dispara onAuthStateChange → se cargan los datos.
      // El perfil "guest" (solo lectura) se resuelve en el efecto de sesión.
    } catch (err: any) {
      alert(`No se pudo entrar como invitado: ${err.message}`);
    } finally {
      setGuestLoading(false);
    }
  };

  const timeOptions = [];
  for (let i = 0; i < 24; i++) {
    const hour = i.toString().padStart(2, '0');
    timeOptions.push(`${hour}:00`);
    timeOptions.push(`${hour}:30`);
  }

  const handleAvatarSelectDuringSignup = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files) return;
    const f = e.target.files?.[0];
    if (!f) return;

    setPendingAvatarFile(f);

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      setPendingAvatarPreview(dataUrl);
      setNewUser(prev => ({ ...prev, profilePic: dataUrl })); // <-- asegura preview y validación
    };
    reader.readAsDataURL(f);
  };

  const handleEditToggleLocation = (location: string) => {
    setEditUser(prev => ({
      ...prev,
      locations: prev.locations.includes(location)
        ? prev.locations.filter(loc => loc !== location)
        : [...prev.locations, location]
    }));
  };

  const handleEditToggleAvailability = (day: string, timeSlot: string) => {
    setEditUser(prev => {
      const newAvailability = { ...prev.availability };
      const daySlots = newAvailability[day] || [];
      if (daySlots.includes(timeSlot)) {
        newAvailability[day] = daySlots.filter(slot => slot !== timeSlot);
      } else {
        newAvailability[day] = [...daySlots, timeSlot];
      }
      return { ...prev, availability: newAvailability };
    });
  };

  const handleSaveEditedMatch = async () => {
    if (!editingMatch) return;
    setLoading(true);
    try {
      // 1) preparar sets para el RPC y contar sets ganados
      let p1SetsWon = 0;
      let p2SetsWon = 0;

      const setsForRPC = (editedMatchData?.sets || [])
        .filter(s => s.score1 !== '' && s.score2 !== '')
        .map((s, idx) => {
          const p1 = parseInt(s.score1, 10);
          const p2 = parseInt(s.score2, 10);

          if (!Number.isNaN(p1) && !Number.isNaN(p2)) {
            if (p1 > p2) p1SetsWon += 1;
            else if (p2 > p1) p2SetsWon += 1;
          }

          return {
            set_number: idx + 1,
            p1_games: p1,
            p2_games: p2,
          };
        });

      // 2) ejecutar tu RPC existente
      const { error: rpcErr } = await supabase.rpc('update_match_result', {
        p_match_id: editingMatch.id,
        p_sets: setsForRPC,
        p_had_pint: editedMatchData.hadPint,
        p_pints_count: editedMatchData.pintsCount,
      });
      if (rpcErr) throw rpcErr;

      // 3) forzar status = 'played'
      // Organizador (no admin) que no juega el partido: la base solo se lo permite por su función.
      const { error: upErr } = actsAsOrganizer(editingMatch)
        ? await supabase.rpc('org_finish_match', {
            p_match_id: editingMatch.id,
            p_anecdote: editedMatchData.anecdote ?? '',
          })
        : await supabase
            .from('matches')
            .update({
              status: 'played',
              anecdote: editedMatchData.anecdote?.trim() || null,
            })
            .eq('id', editingMatch.id)
            .select('id')
            .single();
      if (upErr) throw upErr;

      // 🔹 Avanzar ganador en brackets (knockout tournaments OR playoff matches in league)
      // Se mira el torneo del partido: desde el panel no hay torneo seleccionado.
      const isKnockout = tournaments.find(t => t.id === editingMatch.tournament_id)?.format === 'knockout';
      if (isKnockout || editingMatch.phase === 'finals_main') {
        await advanceWinner(
          {
            ...editingMatch,
            status: 'played',
            player1_sets_won: p1SetsWon,
            player2_sets_won: p2SetsWon,
          } as Match,
          supabase
        );
      }

      // 4) refrescar todo
      await fetchData(session?.user?.id);
      setEditingMatch(null);
      alert('Resultado guardado.');
    } catch (err: any) {
      alert(`Error al guardar el resultado: ${err.message || err}`);
    } finally {
      setLoading(false);
    }
  };



  /** Organizador sin rol admin editando un partido ajeno. */
  const actsAsOrganizer = (m: Match) =>
    isOrganizer && currentUser?.role !== 'admin' &&
    currentUser?.id !== m.home_player_id && currentUser?.id !== m.away_player_id;

  function openEditSchedule(m: Match) {
    const locName = locations.find(l => l.id === m.location_id)?.name || '';
    setEditingSchedule(m);
    setEditedSchedule({
      date: (m.date || '').slice(0, 10),
      time: (m.time || '').slice(0, 5),
      locationName: locName,
      location_details: m.location_details || ''
    });
  }

    function openEditResult(m: Match) {
    const currentSets = matchSets
      .filter(s => s.match_id === m.id)
      .sort((a, b) => (a.set_number ?? 0) - (b.set_number ?? 0))
      .map(s => ({
        score1: String(s.p1_games ?? ''),
        score2: String(s.p2_games ?? ''),
      }));

    const hadPint = m.player1_had_pint || m.player2_had_pint;
    const pintsCount = hadPint
      ? String(Math.max(m.player1_pints ?? 1, m.player2_pints ?? 1))
      : '1';

    setEditedMatchData({
      sets: currentSets.length > 0 ? currentSets : [{ score1: '', score2: '' }],
      hadPint,
      pintsCount,
      anecdote: m.anecdote ?? '',
    });

    setEditingMatch(m);
  }


  const displayNameForShare = (id: string) => {
    const p = profiles.find(pp => pp.id === id);
    if (p?.nickname && p.nickname.trim().length > 0) {
      return p.nickname.trim(); // nickname sin formatear
    }
    return uiName(p?.name || '');
  };

  async function handleSaveEditedSchedule() {
    if (!editingSchedule) return;

    const hour = parseInt((editedSchedule.time || '00:00').split(':')[0], 10);
    let timeBlock: 'Morning' | 'Afternoon' | 'Evening' | null = null;
    if (hour >= 7 && hour < 12) timeBlock = 'Morning';
    else if (hour >= 12 && hour < 18) timeBlock = 'Afternoon';
    else if (hour >= 18 && hour < 23) timeBlock = 'Evening';

    const newLocId = locations.find(l => l.name === editedSchedule.locationName)?.id ?? null;

    try {
      setLoading(true);

      // Control básico de concurrencia: solo si sigue pending/scheduled
      const { error, data } = actsAsOrganizer(editingSchedule)
        ? await supabase.rpc('org_set_match_schedule', {
            p_match_id: editingSchedule.id,
            p_date: editedSchedule.date,
            p_time: editedSchedule.time,
            p_time_block: timeBlock,
            p_location_id: newLocId,
            p_location_details: editedSchedule.location_details,
          }).then(r => ({ error: r.error, data: r.error ? null : [{ id: editingSchedule.id }] }))
        : await supabase
            .from('matches')
            .update({
              date: editedSchedule.date,
              time: editedSchedule.time,
              time_block: timeBlock,
              location_id: newLocId,
              location_details: editedSchedule.location_details
            })
            .eq('id', editingSchedule.id)
            .in('status', ['pending', 'scheduled'])
            .select('id'); // para saber si afectó fila

      if (error) throw error;
      if (!data || data.length === 0) {
        alert('No se pudo guardar. Es posible que el partido haya cambiado de estado o fue editado por otra persona. Refresca la página.');
        return;
      }

      // Notificar reagendado al jugador que NO hizo el cambio (solo si cambió fecha u hora)
      const dateChanged = (editingSchedule.date || '').slice(0, 10) !== editedSchedule.date;
      const timeChanged = (editingSchedule.time || '').slice(0, 5) !== editedSchedule.time;
      if (dateChanged || timeChanged) {
        const actorId = currentUser?.id ?? '';
        const homeId = editingSchedule.home_player_id;
        const awayId = editingSchedule.away_player_id;
        const updatedMatch = {
          ...editingSchedule,
          date: editedSchedule.date,
          time: editedSchedule.time,
          location_id: newLocId,
        } as Match;
        const locName = editedSchedule.locationName || undefined;

        if (actorId === homeId || actorId === awayId) {
          // Un jugador reagendó → avisar al rival
          const recipientId = actorId === homeId ? awayId : homeId;
          if (recipientId) {
            const rivalName = profiles.find(p => p.id === actorId)?.name || 'Rival';
            const payload = buildMatchRescheduledPayload(updatedMatch, rivalName, locName);
            sendPushNotification(recipientId, payload.title, payload.body, payload.url, payload.actions);
          }
        } else if (homeId && awayId) {
          // Admin reagendó → avisar a ambos
          const nameHome = profiles.find(p => p.id === homeId)?.name || 'Rival';
          const nameAway = profiles.find(p => p.id === awayId)?.name || 'Rival';
          const payloadHome = buildMatchRescheduledPayload(updatedMatch, nameAway, locName);
          const payloadAway = buildMatchRescheduledPayload(updatedMatch, nameHome, locName);
          sendPushNotification(homeId, payloadHome.title, payloadHome.body, payloadHome.url, payloadHome.actions);
          sendPushNotification(awayId, payloadAway.title, payloadAway.body, payloadAway.url, payloadAway.actions);
        }
      }

      alert('Partido actualizado.');
      setEditingSchedule(null);
      await fetchData(session?.user.id);
    } catch (err: any) {
      alert(`Error guardando cambios: ${err.message}`);
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  async function handleDeleteScheduledMatch(mArg?: Match) {
    // Si viene como parámetro, borramos ese; si no, usamos el que está abierto en el modal
    const m = mArg ?? editingSchedule;
    if (!m) return;

    // mismos permisos que para editar
    if (!canEditSchedule(m)) {
      alert('Solo el creador, alguno de los jugadores o un admin pueden borrar este partido.');
      return;
    }

    const ok = window.confirm('¿Estás seguro que quieres eliminar este partido?');
    if (!ok) return;

    setLoading(true);
    try {
      // 1) Borrar sets (por si existen)
      const { error: setsErr } = await supabase
        .from('match_sets')
        .delete()
        .eq('match_id', m.id);
      if (setsErr) throw setsErr;

      // 2) Borrar match solo si sigue pendiente/programado
      const { data, error: matchErr } = await supabase
        .from('matches')
        .delete()
        .eq('id', m.id)
        .in('status', ['pending', 'scheduled'])
        .select('id');

      if (matchErr) throw matchErr;
      if (!data || data.length === 0) {
        alert('No se pudo borrar: es posible que el partido ya haya cambiado de estado. Refresca la página.');
        return;
      }

      // 3) Cerrar modal si estaba abierto y refrescar
      if (editingSchedule?.id === m.id) setEditingSchedule(null);
      await fetchData(session?.user.id);
      alert('Partido borrado correctamente.');
    } catch (err: any) {
      alert(`No se pudo borrar el partido: ${err.message || err}`);
    } finally {
      setLoading(false);
    }
  }



  const handleDeleteMatch = async () => {
    if (!editingMatch) return;

    // Permisos básicos: creador del match o admin (ajústalo si quieres permitir también a cualquiera de los dos jugadores)
  const canDelete =
    currentUser?.id === editingMatch.created_by ||
    currentUser?.id === editingMatch.home_player_id ||
    currentUser?.id === editingMatch.away_player_id ||
    currentUser?.role === 'admin';

    if (!canDelete) {
      alert('Solo el creador del partido o un admin pueden borrarlo.');
      return;
    }

    if (!window.confirm('¿Seguro que quieres borrar este partido y todos sus sets? Esta acción no se puede deshacer.')) {
      return;
    }

    setLoading(true);
    try {
      // 1) Borrar sets (por si tu FK no es ON DELETE CASCADE)
      const { error: setErr } = await supabase
        .from('match_sets')
        .delete()
        .eq('match_id', editingMatch.id);
      if (setErr) throw setErr;

      // 2) Borrar partido
      const { error: matchErr } = await supabase
        .from('matches')
        .delete()
        .eq('id', editingMatch.id);
      if (matchErr) throw matchErr;

      // 3) Cerrar modal y refrescar
      setEditingMatch(null);
      await fetchData(session?.user.id);
      alert('Partido borrado correctamente.');
    } catch (err: any) {
      alert(`No se pudo borrar el partido: ${err.message || err}`);
    } finally {
      setLoading(false);
    }
  };


  const updateEditedSetScore = (index: number, field: 'score1' | 'score2', value: string) => {
    const newSets = [...editedMatchData.sets];
    newSets[index][field] = value;
    setEditedMatchData(prev => ({ ...prev, sets: newSets }));
  };

  // --- helpers para el modal de edición de resultados ---
  const addEditedSet = () => {
    setEditedMatchData(prev => ({
      ...prev,
      sets: [...prev.sets, { score1: '', score2: '' }]
    }));
  };

  const removeEditedSet = (idx: number) => {
    setEditedMatchData(prev => ({
      ...prev,
      sets: prev.sets.length > 1 ? prev.sets.filter((_, i) => i !== idx) : prev.sets
    }));
  };


  const handlePasswordReset = async () => {
    // 1. Pedir al usuario su correo electrónico
    const email = prompt("Please enter your email address to reset your password:");
    
    // 2. Verificar si el usuario ingresó un correo
    if (!email) {
      return; // El usuario canceló o no escribió nada
    }

    setLoading(true);
    try {
      // 3. Llamar a la función de Supabase para enviar el correo de reseteo
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin, // URL a la que volverá el usuario después de cambiar la clave
      });

      if (error) throw error;

      // 4. Informar al usuario que revise su correo
      alert("¡Se envió el enlace para restablecer contraseña! Por favor revisa tu email.");

    } catch (err: any) {
      alert(`Error: ${err.message}`);
      console.error("Password reset error:", err);
    } finally {
      setLoading(false);
    }
  };

  const handleJoinTournament = async () => {
    if (!newRegistration.tournamentId || !newRegistration.divisionId) {
      return alert('Por favor selecciona un torneo y una división.');
    }
    if (!currentUser) {
      return alert('No se pudo encontrar el usuario actual. Por favor inicia sesión de nuevo.');
    }

    setLoading(true);
    try {
      // La política de seguridad que ya creamos ("Allow user to insert their own registration")
      // funcionará perfectamente para esta acción.
      const { error } = await supabase.from('tournament_registrations').insert({
        profile_id: currentUser.id,
        tournament_id: newRegistration.tournamentId,
        division_id: newRegistration.divisionId,
      });

      if (error) throw error;

      track('act_join_tournament');
      alert('¡Te registraste exitosamente en el nuevo torneo!');
      setShowJoinModal(false);
      setNewRegistration({ tournamentId: '', divisionId: '' });
      // Opcional: Recargar los datos de registros para que la UI se actualice
      const { data } = await supabase.from('tournament_registrations').select('*');
      if (data) setRegistrations(data as Registration[]);

    } catch (err: any) {
      alert(`Error joining tournament: ${err.message}`);
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const ensurePendingRegistration = async (userId: string) => {
    const raw = localStorage.getItem('pending_registration');
    if (!raw) return;

    const pending = JSON.parse(raw) as { tournament_id: string; division_id: string };
    if (!pending?.tournament_id || !pending?.division_id) {
      localStorage.removeItem('pending_registration');
      return;
    }

    // ¿Ya existe?
    const { data: exists } = await supabase
      .from('tournament_registrations')
      .select('id')
      .eq('profile_id', userId)
      .eq('tournament_id', pending.tournament_id)
      .eq('division_id', pending.division_id)
      .maybeSingle();

    if (!exists) {
      const { error: insErr } = await supabase.from('tournament_registrations').insert({
        profile_id: userId,
        tournament_id: pending.tournament_id,
        division_id: pending.division_id
      }).single();
      if (isClosedError(insErr)) {
        alert('Las inscripciones de ese torneo ya cerraron.');
      } else if (insErr) {
        console.error('Auto-registration insert failed:', insErr);
        return; // deja el localStorage para reintentar en el próximo login
      }
    }

    // Limpia y refresca UI
    localStorage.removeItem('pending_registration');
    const { data: regs } = await supabase.from('tournament_registrations').select('*');
    if (regs) setRegistrations(regs as Registration[]);
  };

  async function ensureLocationIdByName(areaName: string): Promise<string> {
    const { data: loc, error: selErr } = await supabase
      .from('locations')
      .select('id')
      .eq('name', areaName)
      .maybeSingle();
    if (selErr) throw selErr;
    if (loc?.id) return loc.id as string;

    const { data: created, error: insErr } = await supabase
      .from('locations')
      .insert({ name: areaName })
      .select('id')
      .single();
    if (insErr) throw insErr;

    return created.id as string;
  }


  // --- helpers de onboarding post-signup ---
  function buildAvailabilityRowsFromObject(
    availability: Record<string, string[]> | undefined,
    uid: string
  ) {
    const days = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
    const out: any[] = [];
    days.forEach((day, idx) => {
      const slots = availability?.[day] || [];
      slots.forEach(label => {
        const { start, end } = slotToTimes(label); // tu helper existente
        out.push({ profile_id: uid, day_of_week: idx, start_time: start, end_time: end, location_id: null });
      });
    });
    return out;
  }


  // === Helper para cargar torneos y divisiones ===
  async function fetchTournamentsAndDivisions() {
    const { data: ts, error: tErr } = await supabase
      .from('tournaments')
      .select('id,name,season,start_date,end_date,league_end_date,status,format,sort_order,registration_open,registration_deadline')
      .order('sort_order', { ascending: true })
      .order('start_date', { ascending: false });

    if (tErr) throw tErr;

    const { data: ds, error: dErr } = await supabase
      .from('divisions')
      .select('*');
    if (dErr) throw dErr;

    setTournaments(ts || []);
    setDivisions(ds || []);

    const map: Record<string, Division[]> = {};
    (ds || []).forEach(d => {
      (map[d.tournament_id] ||= []).push(d);
    });

    Object.keys(map).forEach(tournamentId => {
      map[tournamentId] = map[tournamentId]
        .slice()
        .sort((a, b) => {
          const ra = divisionRank(a.name);
          const rb = divisionRank(b.name);

          if (ra !== rb) return ra - rb;
          return (a.name || '').localeCompare((b.name || ''), 'es');
        });
    });

    setDivisionsByTournament(map);
  }



  async function persistOnboarding(uid: string, onboarding: {
    name: string;
    email: string;
    profilePic?: string;
    locations: string[];
    availability: Record<string,string[]>;
    tournament_id: string;
    division_id: string;
  }) {
    // 1) Perfil
    const { error: profErr } = await supabase
      .from('profiles')
      .upsert({ id: uid, name: onboarding.name, email: onboarding.email, role: 'player' }, { onConflict: 'id' });
    if (profErr) throw profErr;

    // 2) Avatar (si viene como dataURL)
    if (onboarding.profilePic) {
      const fileBlob = dataURItoBlob(onboarding.profilePic); // <— usa la que SÍ existe
      const path = `${uid}.jpg`;
      const up = await supabase.storage.from('avatars').upload(path, fileBlob, { upsert: true });
      if (up.error) throw up.error;

      const { data: pub } = supabase.storage.from('avatars').getPublicUrl(path);
      const { error: upd } = await supabase
        .from('profiles')
        .update({ avatar_url: pub.publicUrl })
        .eq('id', uid);
      if (upd) throw upd;
    }

    // 3) Registro en torneo/división (si no existe)
    const { data: exists } = await supabase
      .from('tournament_registrations')
      .select('id')
      .eq('profile_id', uid).eq('tournament_id', onboarding.tournament_id).eq('division_id', onboarding.division_id)
      .maybeSingle();
    if (!exists) {
      const { error: regErr } = await supabase.from('tournament_registrations').insert({
        profile_id: uid, tournament_id: onboarding.tournament_id, division_id: onboarding.division_id
      }).single();
      if (regErr && !isClosedError(regErr)) throw regErr;
      if (regErr) alert('Las inscripciones de ese torneo ya cerraron.');
    }

    // 4) Availability (evita ON CONFLICT: borramos y reinsertamos)
    const rows = buildAvailabilityRowsFromObject(onboarding.availability, uid);
    await supabase.from('availability').delete().eq('profile_id', uid);
    if (rows.length) {
      const { error: avErr } = await supabase.from('availability').insert(rows);
      if (avErr) throw avErr;
    }

    // 5) Zonas preferidas -> profile_locations (resolver id por nombre; crear si falta)
    await supabase.from('profile_locations').delete().eq('profile_id', uid);
    for (const areaName of onboarding.locations) {
      let { data: loc, error: selErr } = await supabase.from('locations').select('id').eq('name', areaName).maybeSingle();
      if (selErr) throw selErr;
      let locId = loc?.id as string | undefined;
      if (!locId) {
        const { data: created, error: insErr } = await supabase.from('locations').insert({ name: areaName }).select('id').single();
        if (insErr) throw insErr;
        locId = created.id;
      }
      const { error: plErr } = await supabase.from('profile_locations').insert({ profile_id: uid, location_id: locId! });
      if (plErr) throw plErr;
    }
  }

  async function ensurePendingOnboarding(userId: string, sessionUser: User) {
    // 1) Carga lo pendiente guardado en navegador
    const raw = sessionStorage.getItem(PENDING_KEY) ?? localStorage.getItem(PENDING_KEY);
    if (!raw) return;

    setLoading(true);
    try {
      const onboarding = JSON.parse(raw) || {};

      // --- A. PERFIL (upsert básico) ---
      const { error: profileErr } = await supabase.from('profiles').upsert({
        id: userId,
        name: onboarding.name ?? sessionUser?.user_metadata?.name ?? '',
        email: onboarding.email ?? sessionUser?.email ?? '',
        role: 'player',
        postal_code: onboarding.postal_code ?? null,
      });
      if (profileErr) throw profileErr;

      // --- B. FOTO DE PERFIL (opcional si viene) ---
      const picDataUrl: string | undefined =
        onboarding.profilePicDataUrl || onboarding.profilePic;

      if (picDataUrl) {
        // Photo from sessionStorage (same tab)
        const file = dataURLtoFile(picDataUrl, `${userId}.jpg`);
        const { error: uploadErr } = await supabase.storage
          .from('avatars')
          .upload(`${userId}.jpg`, file, { upsert: true });
        if (uploadErr) throw uploadErr;

        const { data: urlData } = supabase.storage
          .from('avatars')
          .getPublicUrl(`${userId}.jpg`);
        await supabase.from('profiles').update({ avatar_url: urlData.publicUrl }).eq('id', userId);
      } else {
        // Fallback: check if photo was pre-uploaded during registration (different tab/browser scenario)
        const pendingPath = `pending_${userId}.jpg`;
        const { data: pendingFile } = await supabase.storage.from('avatars').download(pendingPath);
        if (pendingFile) {
          // Move: upload to final path and delete pending
          await supabase.storage.from('avatars').upload(`${userId}.jpg`, pendingFile, { upsert: true });
          await supabase.storage.from('avatars').remove([pendingPath]);

          const { data: urlData } = supabase.storage.from('avatars').getPublicUrl(`${userId}.jpg`);
          await supabase.from('profiles').update({ avatar_url: urlData.publicUrl }).eq('id', userId);
        }
      }

      // --- C. TORNEO + DIVISIÓN ---
      // Preferimos RPC si existe:
      if (onboarding.tournament_id && onboarding.division_id) {
        // Opción RPC (dejar este bloque; si tu proyecto no tiene la función, se usa el fallback)
        const { error: rpcErr } = await supabase.rpc('register_player_for_tournament', {
          p_tournament_id: onboarding.tournament_id,
          p_division_id: onboarding.division_id,
        });
        if (rpcErr) {
          // Fallback directo a tabla intermedia si el RPC no existe en tu BBDD
          const { error: directErr } = await supabase
            .from('tournament_registrations')
            .upsert({
              tournament_id: onboarding.tournament_id,
              division_id: onboarding.division_id,
              profile_id: userId,
            }, { onConflict: 'tournament_id,profile_id' });
          if (directErr && !isClosedError(directErr)) throw directErr;
          if (directErr) alert('Las inscripciones de ese torneo ya cerraron. Tu perfil se guardó igual.');
        }
      }

      // --- D. AVAILABILITY ---
      // Acepta objeto expandido o comprimido (availability_comp)
      let availabilityExpanded: Record<string, string[]> = {};
      if (onboarding.availability && typeof onboarding.availability === 'object') {
        availabilityExpanded = onboarding.availability;
      } else if (onboarding.availability_comp && typeof decompressAvailability === 'function') {
        availabilityExpanded = decompressAvailability(onboarding.availability_comp) || {};
      }

      // buildAvailabilityRowsFromObject DEBE aceptar undefined y usar ?.[day]
      const availabilityRows = buildAvailabilityRowsFromObject(availabilityExpanded, userId);

      await supabase.from('availability').delete().eq('profile_id', userId);
      if (availabilityRows.length > 0) {
        const { error: avErr } = await supabase.from('availability').insert(availabilityRows);
        if (avErr) throw avErr;
      }

      // --- E. PREFERRED LOCATIONS ---
      const locationsArr: string[] = Array.isArray(onboarding.locations) ? onboarding.locations : [];
      await supabase.from('profile_locations').delete().eq('profile_id', userId);
      if (locationsArr.length > 0) {
        for (const areaName of locationsArr) {
          const locId = await ensureLocationIdByName(areaName);
          const { error: linkErr } = await supabase
            .from('profile_locations')
            .insert({ profile_id: userId, location_id: locId });
          if (linkErr) throw linkErr;
        }
      }


      // --- F. Limpieza y recarga ---
      sessionStorage.removeItem(PENDING_KEY);
      localStorage.removeItem(PENDING_KEY);
      await loadInitialData?.(userId);
      console.log('Onboarding completado correctamente.');
    } catch (err) {
      console.error('Error completando onboarding:', err);
      // Non-blocking: clear pending data so user isn't stuck in a loop
      sessionStorage.removeItem(PENDING_KEY);
      localStorage.removeItem(PENDING_KEY);
    } finally {
      setLoading(false);
    }
  }


  const handleLogout = async () => {
    await supabase.auth.signOut();
    setCurrentUser(null);
    setLoginView(true);
    setSelectedDivision(null);
    setSelectedPlayer(null);
    setShowMap(false);
    setShowBuscarClases(false);
    setShowCourtFinder(false);
    setSelectedTournament(null);
    setEditProfile(false);
    try { sessionStorage.removeItem(NAV_STATE_KEY); } catch {}
  };

  const openEditProfile = async () => {
    if (!currentUser) return;

    setLoading(true);
    try {
      // Cargamos la disponibilidad y locaciones actuales del usuario
      const [availRes, locsRes] = await Promise.all([
        supabase.from('availability').select('*').eq('profile_id', currentUser.id),
        supabase.from('profile_locations').select('locations(name)').eq('profile_id', currentUser.id)
      ]);

      if (availRes.error) throw availRes.error;
      if (locsRes.error) throw locsRes.error;

      // Mapeamos los datos de disponibilidad (sin colisiones por includes)
      const availabilityMap = (availRes.data || []).reduce((acc, slot: any) => {
        const day = days[slot.day_of_week]; // Monday=0 ... Sunday=6
        const start = String(slot.start_time || '').slice(0, 5); // 'HH:MM'
        let timeSlotLabel: string | null = null;

        if (start === '07:00') timeSlotLabel = 'Morning (07:00-12:00)';
        else if (start === '12:00') timeSlotLabel = 'Afternoon (12:00-18:00)';
        else if (start === '18:00') timeSlotLabel = 'Evening (18:00-22:00)';

        if (day && timeSlotLabel) {
          (acc[day] ||= []).push(timeSlotLabel);
        }
        return acc;
      }, {} as Record<string, string[]>);


      // Le decimos a TypeScript que trate cada 'item' como 'any' para evitar el error de tipo.
      const locationNames = (locsRes.data || [])
        .map((item: any) => item.locations?.name)
        .filter(Boolean) as string[];

      // Llenamos el estado de edición con toda la información
      setEditUser({
        name: currentUser.name ?? '',
        email: session?.user?.email ?? currentUser.email ?? '',
        password: '',
        profilePic: currentUser.avatar_url || '',
        availability: availabilityMap,
        locations: locationNames,
        postal_code: currentUser.postal_code ?? '',
        nickname: currentUser.nickname ?? '',
      });

      setPendingAvatarFile(null);
      setEditProfile(true);

    } catch (err: any) {
      console.error("Error opening profile for edit:", err);
      alert(`Could not load profile data: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const goToMyPlayerProfile = () => {
    if (!currentUser) return;
    if (currentUser.role === 'guest') return; // invitado no tiene perfil propio

    const latestTournament = getLatestTournamentForUser(currentUser.id);
    if (!latestTournament) {
      alert('No se encontraron torneos para este jugador aún.');
      return;
    }
    
    const reg = registrations.find(
      r =>
        r.profile_id === currentUser.id &&
        r.tournament_id === latestTournament.id
    );

    if (!reg) {
      alert('No se encontró división para este jugador aún.');
      return;
    }

    const division = divisions.find(d => d.id === reg.division_id);
    if (!division) {
      alert('División no encontrada.');
      return;
    }

    setSelectedTournament(latestTournament);
    setSelectedDivision(division);
    setSelectedPlayer(currentUser);
    setPlayerProfileTab('overview');
    setEditingPlayerCard(false);
    setPlayerCardSaveMessage('');
    window.scrollTo(0, 0);
  };

  // Abre mi perfil directamente en la pestaña "Ficha Personal"
  const goToMyFicha = () => {
    // Al cambiar de jugador, un efecto vuelve a "Overview"; la marca hace que abra en "Ficha".
    if (selectedPlayer?.id !== currentUser?.id) pendingProfileTabRef.current = 'ficha';
    goToMyPlayerProfile();
    setPlayerProfileTab('ficha');
  };

  // Navigate to the current user's active division (latest tournament)
  const goToMyDivision = () => {
    if (!currentUser) return;
    const latestTournament = getLatestTournamentForUser(currentUser.id);
    if (!latestTournament) return;
    const reg = registrations.find(
      r => r.profile_id === currentUser.id && r.tournament_id === latestTournament.id
    );
    if (!reg) return;
    const division = divisions.find(d => d.id === reg.division_id);
    if (!division) return;
    setSelectedTournament(latestTournament);
    setSelectedDivision(division);
    setSelectedPlayer(null);
    setShowNavMenu(false);
    window.scrollTo(0, 0);
  };

  // ── Nav Menu ──────────────────────────────────────────────────────────────
  // Cabecera estándar: menú, logo, volver, título y perfil.
  const renderAppHeader = (title: string, backLabel: string, onBackClick: () => void) => (
    <header className="bg-white shadow-lg sticky top-0 z-10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowNavMenu(v => !v)}
              className="p-3 sm:p-2 rounded-full hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0"
              aria-label="Abrir menú"
              title="Menú"
            >
              <svg className="w-7 h-7 sm:w-6 sm:h-6 text-gray-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16"/>
              </svg>
            </button>
            <img src="/ppc-logo.png" alt="PPC Logo" className="w-auto h-10 sm:h-12 md:h-14 lg:h-16 object-contain" />
            <div className="ml-2">
              <button
                onClick={onBackClick}
                className="text-emerald-700 hover:text-emerald-900 font-semibold text-sm mb-0.5 flex items-center gap-1"
              >
                {backLabel}
              </button>
              <h1 className="text-2xl sm:text-3xl font-bold text-gray-800">{title}</h1>
            </div>
          </div>
          {currentUser && (
            <div className="flex items-center gap-2 md:gap-4">
              <button
                type="button"
                onClick={goToMyPlayerProfile}
                className="min-w-0 max-w-[58vw] md:max-w-none text-right hover:opacity-80 transition hidden sm:block"
              >
                <p className="truncate font-semibold text-gray-800">{uiName(currentUser.name)}</p>
                <p className="truncate text-sm text-gray-600">{currentUserLatestTournamentName}</p>
              </button>
              <button
                type="button"
                onClick={goToMyPlayerProfile}
                className="rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 shrink-0"
                aria-label="Ir a mi perfil de jugador"
                title="Ir a mi perfil de jugador"
              >
                <img
                  src={avatarSrc(currentUser)}
                  onError={(e) => { (e.currentTarget as HTMLImageElement).src = '/default-avatar.png'; }}
                  alt="Profile"
                  className="h-10 w-10 rounded-full object-cover ring-1 ring-gray-200 hover:opacity-90 transition"
                />
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );

  const renderNavMenu = () => {
    if (!currentUser || !showNavMenu) return null;

    const hasActiveDivision = (() => {
      const t = getLatestTournamentForUser(currentUser.id);
      if (!t) return false;
      return registrations.some(r => r.profile_id === currentUser.id && r.tournament_id === t.id);
    })();

    // Fully reset all navigation state before going somewhere new
    const resetNav = () => {
      setSelectedTournament(null);
      setSelectedDivision(null);
      setSelectedPlayer(null);
      setShowHallOfFameView(false);
      setShowHistoricTournaments(false);
      setShowMap(false);
      setShowBuscarClases(false);
      setShowCourtFinder(false);
      setShowBookingPanel(false);
      setShowMonitor(false);
      setShowMonitorTips(false);
      setShowMarcador(false);
      setShowStreamingGuide(false);
      setShowMatchForms(false);
      setCameFromHistoric(false);
      setShowNavMenu(false);
      window.scrollTo(0, 0);
    };

    const menuItem = (
      icon: React.ReactNode,
      label: string,
      onClick: () => void,
      className = '',
      beta = false
    ) => (
      <button
        type="button"
        onClick={onClick}
        className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-left text-sm font-medium transition-all hover:bg-white/10 active:scale-[0.98] ${className}`}
      >
        <span className="w-6 h-6 flex items-center justify-center shrink-0 opacity-80">{icon}</span>
        <span>{label}</span>
        {beta && <span className="ml-auto text-xs bg-emerald-400/20 text-emerald-200 px-1.5 py-0.5 rounded-full font-bold uppercase tracking-wider">Beta</span>}
      </button>
    );

    const divider = () => <div className="my-1 h-px bg-white/10 mx-2" />;

    const activeTournaments = tournaments
      .filter(t => t.status === 'active')
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));

    return (
      <>
        {/* Backdrop — only on mobile */}
        <div
          className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm lg:hidden"
          onClick={() => setShowNavMenu(false)}
          aria-hidden="true"
        />

        {/* Drawer panel — fixed on mobile, static sidebar on desktop */}
        <div className="fixed top-0 left-0 z-50 h-full w-72 max-w-[85vw] flex flex-col bg-gradient-to-b from-emerald-800 via-emerald-800 to-emerald-900 shadow-2xl">

          {/* Header */}
          <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
            <div className="flex items-center gap-3">
              <img
                src={avatarSrc(currentUser)}
                onError={(e) => { (e.currentTarget as HTMLImageElement).src = '/default-avatar.png'; }}
                alt="avatar"
                className="h-9 w-9 rounded-full object-cover ring-2 ring-white/30"
              />
              <div className="min-w-0">
                <p className="text-white font-semibold text-sm truncate">{uiName(currentUser.name)}</p>
                <p className="text-white/60 text-xs truncate">{currentUser.email}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowNavMenu(false)}
              className="p-1.5 rounded-lg hover:bg-white/10 text-white/70 hover:text-white transition"
              aria-label="Cerrar menú"
            >
              <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          {/* Menu items */}
          <nav
            className="flex-1 overflow-y-auto px-3 py-3 space-y-0.5 text-white relative"
            onScroll={(e) => {
              const el = e.currentTarget;
              const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 20;
              const hint = el.parentElement?.querySelector('[data-scroll-hint]') as HTMLElement | null;
              if (hint) hint.style.opacity = atBottom ? '0' : '1';
            }}
          >

            {!isGuest && menuItem(
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5"><circle cx="12" cy="7" r="4"/><path d="M6 21c0-3.314 2.686-6 6-6s6 2.686 6 6" strokeLinecap="round"/></svg>,
              'Mi Perfil',
              () => { openEditProfile(); setShowNavMenu(false); }
            )}

            {hasActiveDivision && menuItem(
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5"><path strokeLinecap="round" strokeLinejoin="round" d="M3 10h18M3 14h18M10 3v18M14 3v18" opacity="0.4"/><rect x="3" y="3" width="18" height="18" rx="2"/></svg>,
              'Ir a mi División',
              goToMyDivision
            )}

            {hasActiveDivision && menuItem(
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5"><path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>,
              'Agendar Partido',
              () => { goToMyDivision(); setShowMatchForms(true); setMatchFormsTab('schedule'); setShowNavMenu(false); }
            )}

            {hasActiveDivision && menuItem(
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5"><path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>,
              'Agregar Resultado',
              () => { goToMyDivision(); setShowMatchForms(true); setMatchFormsTab('result'); setShowNavMenu(false); }
            )}

            {divider()}

            {menuItem(
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5"><path strokeLinecap="round" strokeLinejoin="round" d="M3 12l9-9 9 9M5 10v10a1 1 0 001 1h4v-5h4v5h4a1 1 0 001-1V10"/></svg>,
              'Menú principal',
              resetNav
            )}

            {divider()}

            {/* Player search */}
            <NavPlayerSearch
              profiles={profiles}
              registrations={registrations}
              tournaments={tournaments.filter(t => t.status !== 'draft')}
              divisions={divisions}
              onSelect={(player: Profile, tournament: Tournament, division: Division) => {
                resetNav();
                setSelectedTournament(tournament);
                setSelectedDivision(division);
                setSelectedPlayer(player);
                setPlayerProfileTab('ficha');
                setEditingPlayerCard(false);
                setPlayerCardSaveMessage('');
              }}
            />

            {divider()}

            {/* Active tournaments + divisions */}
            {activeTournaments.length > 0 && (
              <NavTournamentsSection
                tournaments={activeTournaments.filter(t => t.format !== 'knockout')}
                divisions={divisions}
                registrations={registrations}
                onSelectTournament={(t: Tournament) => {
                  resetNav();
                  setSelectedTournament(t);
                }}
                onSelectDivision={(t: Tournament, d: Division) => {
                  resetNav();
                  setSelectedTournament(t);
                  setSelectedDivision(d);
                }}
              />
            )}

            {divider()}

            {menuItem(
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5"><path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>,
              'Torneos Históricos',
              () => { resetNav(); setShowHistoricTournaments(true); }
            )}

            {menuItem(
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5"><path strokeLinecap="round" strokeLinejoin="round" d="M5 3l14 9-14 9V3z"/></svg>,
              'Salón de la Fama',
              () => { resetNav(); setShowHallOfFameView(true); setHallOfFameViewMode('division'); setHallOfFameTournamentIds(new Set()); setHallOfFameDivisionKeys(new Set()); setHallOfFameLeagueFilter('all'); setHallOfFameFiltersOpen(false); }
            )}

            {divider()}

            {canSeeDashboard && menuItem(
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5"><path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z"/></svg>,
              '📊 Dashboard Admin',
              () => { resetNav(); setShowAdminDashboard(true); }
            )}

            {menuItem(
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5"><circle cx="11" cy="11" r="8"/><path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35"/></svg>,
              'Buscador Cancha 2.0',
              () => { resetNav(); setShowMonitor(true); },
              '',
              true
            )}

            {menuItem(
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5"><path strokeLinecap="round" strokeLinejoin="round" d="M9 17V7m0 10l-3-3m3 3l3-3M15 7v10m0-10l-3 3m3-3l3 3"/></svg>,
              'Marcador',
              () => { resetNav(); setShowMarcador(true); },
              '',
              true
            )}

            {currentUser.id === BUSCAR_CLASES_ALLOWED_ID && menuItem(
              <span className="text-base">🎾</span>,
              'Buscar Clases',
              () => { resetNav(); setShowBuscarClases(true); }
            )}

            {(isBookingAdmin || visibleBookingAccounts.length > 0) && menuItem(
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5"><rect x="3" y="4" width="18" height="18" rx="2"/><path strokeLinecap="round" d="M16 2v4M8 2v4M3 10h18"/></svg>,
              'Reservas automáticas',
              () => { resetNav(); setShowBookingPanel(true); }
            )}

            {divider()}

            {menuItem(
              <svg viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5"><path d="M7 2h10a5 5 0 015 5v10a5 5 0 01-5 5H7a5 5 0 01-5-5V7a5 5 0 015-5zm0 2a3 3 0 00-3 3v10a3 3 0 003 3h10a3 3 0 003-3V7a3 3 0 00-3-3H7zm5 3a5 5 0 110 10 5 5 0 010-10zm0 2.5a2.5 2.5 0 100 5 2.5 2.5 0 000-5zM17.5 6a1 1 0 110 2 1 1 0 010-2z"/></svg>,
              '@pintapostchampionship',
              () => { window.open('https://instagram.com/pintapostchampionship', '_blank', 'noopener,noreferrer'); setShowNavMenu(false); }
            )}

          </nav>

          {/* Scroll hint — hides when scrolled to bottom */}
          <div data-scroll-hint className="lg:hidden pointer-events-none px-3 py-1 flex justify-center border-t border-white/5 bg-gradient-to-t from-emerald-900 to-transparent transition-opacity duration-300">
            <span className="text-xs text-white/70 flex items-center gap-1">
              <svg className="w-3 h-3 animate-bounce" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7"/></svg>
              desliza para ver más
              <svg className="w-3 h-3 animate-bounce" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7"/></svg>
            </span>
          </div>

          {/* Join at bottom (oculto para invitados) */}
          {!isGuest && (
          <div className="px-3 pt-2 pb-1">
            <button
              type="button"
              onClick={() => { setShowJoinModal(true); setShowNavMenu(false); }}
              className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-left text-sm font-medium text-white/70 hover:bg-white/10 hover:text-white transition-all active:scale-[0.98]"
            >
              <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4"/>
              </svg>
              <span>Unirse a un Torneo</span>
            </button>
          </div>
          )}

          {/* Logout */}
          <div className="px-3 pb-5 pt-2 border-t border-white/10">
            <ThemePicker />
            {/* Push notification toggle */}
            {pushSupported && pushPermission !== 'denied' && (
              <button
                type="button"
                onClick={() => { if (pushSubscribed) { pushUnsubscribe(); } else { pushSubscribe(); } }}
                disabled={pushLoading}
                className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-left text-sm font-medium text-white/70 hover:bg-white/10 hover:text-white transition-all active:scale-[0.98] disabled:opacity-50 mb-1"
              >
                <span className="w-6 h-6 flex items-center justify-center shrink-0 opacity-80">🔔</span>
                <span>{pushSubscribed ? 'Desactivar notificaciones' : 'Activar notificaciones'}</span>
                {pushSubscribed && <span className="ml-auto text-xs text-emerald-300">●</span>}
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowLogoutConfirm(true)}
              className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-left text-sm font-medium text-red-300 hover:bg-red-500/20 hover:text-red-200 transition-all active:scale-[0.98]"
            >
              <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 16l-4-4m0 0l4-4m-4 4h11"/>
                <path strokeLinecap="round" strokeLinejoin="round" d="M13 7V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2h4a2 2 0 002-2v-2"/>
              </svg>
              <span>Cerrar sesión</span>
            </button>
          </div>
        </div>

        {/* Logout confirmation modal */}
        {showLogoutConfirm && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl p-6 w-full max-w-sm">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center shrink-0">
                  <svg className="w-5 h-5 text-red-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 16l-4-4m0 0l4-4m-4 4h11"/>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M13 7V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2h4a2 2 0 002-2v-2"/>
                  </svg>
                </div>
                <div>
                  <p className="font-semibold text-gray-900">¿Cerrar sesión?</p>
                  <p className="text-sm text-gray-500">Tendrás que volver a iniciar sesión.</p>
                </div>
              </div>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowLogoutConfirm(false)}
                  className="flex-1 px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-medium text-gray-700 hover:bg-gray-50 transition"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => { setShowLogoutConfirm(false); setShowNavMenu(false); handleLogout(); }}
                  className="flex-1 px-4 py-2.5 rounded-xl bg-red-600 text-white text-sm font-medium hover:bg-red-700 transition"
                >
                  Sí, salir
                </button>
              </div>
            </div>
          </div>
        )}
      </>
    );
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileError(null);

    try {
      const uid = session?.user?.id;
      if (!uid) throw new Error('No active session.');

      // --- LÓGICA DE GUARDADO DE PREFERENCIAS AÑADIDA ---
      
      // 1. Guardar Availability
      const availabilityRows = buildAvailabilityRowsFromObject(editUser.availability, uid);
      await supabase.from('availability').delete().eq('profile_id', uid);
      if (availabilityRows.length > 0) {
        const { error: avErr } = await supabase.from('availability').insert(availabilityRows);
        if (avErr) throw avErr;
      }

      // 2. Guardar Locations (crea si falta)
      await supabase.from('profile_locations').delete().eq('profile_id', uid);
      if (editUser.locations.length > 0) {
        for (const areaName of editUser.locations) {
          const locId = await ensureLocationIdByName(areaName);
          const { error: linkErr } = await supabase
            .from('profile_locations')
            .insert({ profile_id: uid, location_id: locId });
          if (linkErr) throw linkErr;
        }
      }


      // 3. Subir avatar si se seleccionó un archivo nuevo
      let newAvatarUrl: string | undefined;
      if (pendingAvatarFile) {
        const path = `${uid}.jpg`;
        const { error: uploadError } = await supabase.storage.from('avatars').upload(path, pendingAvatarFile, { upsert: true });
        if (uploadError) throw uploadError;
        const { data: pub } = supabase.storage.from('avatars').getPublicUrl(path);
        newAvatarUrl = pub.publicUrl;
      }

      // 4. Actualizar perfil (nombre y avatar_url)
      const { error: upErr } = await supabase.from('profiles').update({
          name: editUser.name,
          avatar_url: newAvatarUrl ?? currentUser?.avatar_url ?? undefined,
          postal_code: editUser.postal_code || null,
          nickname: editUser.nickname?.trim() || null,
        }).eq('id', uid);
      if (upErr) throw upErr;

      // 5. Cambiar contraseña si se escribió una
      if (editUser.password.trim()) {
        const { error: pwErr } = await supabase.auth.updateUser({ password: editUser.password });
        if (pwErr) throw pwErr;
      }

      // 6. Refrescar todos los datos y cerrar el modal
      await fetchData(uid);
      
      // Refrescar vista del perfil seleccionado si es el propio
      if (selectedPlayer?.id === uid) {
        const [{ data: av }, { data: pls }] = await Promise.all([
          supabase.from('availability').select('*').eq('profile_id', uid),
          supabase.from('profile_locations').select('location_id').eq('profile_id', uid),
        ]);

        setSelectedPlayerAvailability(av || []);
        if (pls && Array.isArray(pls)) {
          const names = pls
            .map(pl => locations.find(l => l.id === pl.location_id)?.name)
            .filter((n): n is string => Boolean(n));
          setSelectedPlayerAreas(names);
        }
      }

      setEditProfile(false);
      alert('¡Perfil actualizado exitosamente!');

    } catch (err: any) {
      console.error('save profile error:', err);
      setProfileError(err?.message ?? 'Failed to save profile');
    } finally {
      setSavingProfile(false);
    }
  };


  const copyToClipboardFallback = (text: string) => {
    if (typeof window !== 'undefined') {
      const textArea = document.createElement('textarea');
      textArea.value = text;
      textArea.style.position = 'fixed';
      textArea.style.opacity = '0';
      textArea.style.left = '-999999px';
      textArea.style.top = '-999999px';
      document.body.appendChild(textArea);
      textArea.focus();
      textArea.select();
      try {
        document.execCommand('copy');
        alert('El mensaje es demasiado largo para compartir por WhatsApp. Se copió al portapapeles. Por favor pégalo manualmente en WhatsApp.');
      } catch (err) {
        alert('No se pudo copiar al portapapeles. Por favor copia manualmente el mensaje y pégalo en WhatsApp.');
      }
      document.body.removeChild(textArea);
    }
  };

  function safeShareOnWhatsApp(message: string) {
    const MAX_LENGTH = 4000; // Límite seguro para la mayoría de las plataformas

    // 1. Si el mensaje es muy largo, lo copiamos y avisamos al usuario.
    if (message.length > MAX_LENGTH) {
      navigator.clipboard.writeText(message).then(() => {
        alert('La lista de partidos es demasiado larga para compartir directamente. Se copió al portapapeles. Por favor pégala en WhatsApp.');
      }).catch(() => {
        alert('La lista de partidos es demasiado larga para compartir directamente y no se pudo copiar. Por favor intenta copiarla manualmente.');
      });
      return;
    }

    // 2. Si el mensaje es corto, intentamos usar la API moderna para compartir.
    const shareData = {
      title: 'PPC Scheduled Matches',
      text: message
    };

    if (typeof navigator !== 'undefined' && navigator.share) {
      // Intentamos compartir los datos enriquecidos.
      navigator.share(shareData)
        .then(() => console.log('Successful share'))
        .catch((error) => {
          console.error('Web Share API failed:', error);
          // Si la Web Share API falla, abrimos el enlace de WhatsApp como respaldo.
          const fallbackUrl = `https://wa.me/?text=${encodeURIComponent(message)}`;
          window.open(fallbackUrl, '_blank');
        });
    } else {
      // Si la Web Share API no existe (ej. en un PC), abrimos el enlace directamente.
      const fallbackUrl = `https://wa.me/?text=${encodeURIComponent(message)}`;
      window.open(fallbackUrl, '_blank');
    }
  }


  function isCupTournament(t: Tournament) {
    return t.format === 'knockout' || /cup/i.test(t.name);
  }

  function getLatestTournamentForUser(profileId: string) {
    const userTournaments = registrations
      .filter(r => r.profile_id === profileId)
      .map(r => tournaments.find(t => t.id === r.tournament_id))
      .filter((t): t is Tournament => !!t && t.status !== 'draft');

    // Excluir Cups (PPC Cup, etc.)
    const nonCup = userTournaments.filter(t => !isCupTournament(t));

    // Preferir activos
    const activeNonCup = nonCup.filter(t => t.status === 'active');

    const candidates = activeNonCup.length
      ? activeNonCup
      : (nonCup.length ? nonCup : userTournaments);

    if (candidates.length === 0) return null;

    // Orden: activos primero (por si acaso), luego start_date desc, luego sort_order desc
    const sorted = [...candidates].sort((a, b) => {
      const aActive = a.status === 'active' ? 1 : 0;
      const bActive = b.status === 'active' ? 1 : 0;
      if (aActive !== bActive) return bActive - aActive;

      const byStart = (b.start_date || '').localeCompare(a.start_date || '');
      if (byStart !== 0) return byStart;

      return (b.sort_order ?? 0) - (a.sort_order ?? 0);
    });

    return sorted[0];
  }

  const currentUserLatestTournamentName = currentUser
    ? (getLatestTournamentForUser(currentUser.id)?.name || 'No tournaments')
    : 'No tournaments';

  const getChampionProfileById = (playerId?: string | null) => {
    if (!playerId) return null;
    return profiles.find(p => p.id === playerId)
      || historicPlayers.find(p => p.id === playerId)
      || null;
  };

  // ¿El torneo tiene alguna final (finals_main + F + played)? Si la tiene,
  // solo mostramos campeones de divisiones con final real (evita duplicados por
  // divisiones "fantasma" como Anita Lizana/Serena Williams que solo son fases de grupo).
  // Si NO tiene ninguna final (ej. PPC Cup por standings), permitimos el fallback.
  const tournamentHasAnyFinal = (tournamentId: string) =>
    matches.some(m =>
      m.tournament_id === tournamentId &&
      m.phase === 'finals_main' &&
      m.knockout_round === 'F' &&
      m.status === 'played'
    );

  const getHallOfFameWinnerForDivision = (tournamentId: string, divisionId: string) => {
    const finalsMainMatches = matches.filter(m =>
      m.tournament_id === tournamentId &&
      m.division_id === divisionId &&
      m.phase === 'finals_main' &&
      m.knockout_round === 'F' &&
      m.status === 'played'
    );

    const finalMatch = finalsMainMatches[0];

    if (finalMatch) {
      const winnerId =
        finalMatch.player1_sets_won > finalMatch.player2_sets_won
          ? getMatchHomeId(finalMatch)
          : finalMatch.player2_sets_won > finalMatch.player1_sets_won
          ? getMatchAwayId(finalMatch)
          : null;

      if (winnerId) {
        const winner = getChampionProfileById(winnerId);
        if (winner) return winner;
      }
    }

    // Si el torneo tiene finales en otras divisiones pero ESTA no, no rellenamos
    // con el primero de la tabla (esa división no coronó campeón por final).
    if (tournamentHasAnyFinal(tournamentId)) return null;

    const divisionStandings = standings
      .filter(s => s.tournament_id === tournamentId && s.division_id === divisionId)
      .slice()
      .sort((a, b) => {
        if (b.points !== a.points) return b.points - a.points;
        if (b.set_diff !== a.set_diff) return b.set_diff - a.set_diff;

        const aGamesDiff = (a.games_won || 0) - (a.games_lost || 0);
        const bGamesDiff = (b.games_won || 0) - (b.games_lost || 0);
        if (bGamesDiff !== aGamesDiff) return bGamesDiff - aGamesDiff;

        return (a.name || '').localeCompare(b.name || '');
      });

    const firstPlace = divisionStandings[0];
    if (!firstPlace?.profile_id) return null;

    return getChampionProfileById(firstPlace.profile_id);
  };

  const getHallOfFameDivisionSortRank = (name?: string | null) => {
    const n = (name || '').trim().toLowerCase();

    if (n === 'oro') return 1;
    if (n === 'plata') return 2;
    if (n === 'bronce') return 3;
    if (n === 'cobre') return 4;
    if (n === 'hierro') return 5;
    if (n === 'diamante') return 6;

    if (n === 'anita lizana') return 20;
    if (n === 'serena williams') return 21;
    if (n === 'élite') return 22;
    if (n === 'élite 1') return 23;
    if (n === 'élite 2') return 24;

    // Torneos especiales al final: PPC Cup antes que "Otros Torneos" (Andrea Vivaldi, etc.)
    if (n === 'ppc cup') return 90;
    if (n === 'principal') return 91; // Andrea Vivaldi → "Otros Torneos"

    return 99;
  };

  type HofEntry = {
    tournamentId: string;
    tournamentName: string;
    tournamentEndDate: string;
    year: string;
    league: 'ppc' | 'wppc' | 'special';
    divisionId: string;
    divisionName: string;
    divisionKey: string;
    divisionLabel: string;
    winnerId: string;
    winnerName: string;
    winnerAvatar: string | null;
  };

  // Todos los campeones (sin filtrar) — base para opciones de filtro y vistas
  const hallOfFameAllEntries: HofEntry[] = tournaments
    .filter(t => t.status === 'closed' || t.status === 'completed' || t.status === 'finished')
    .filter(t => !isCalibrationTournamentByName(t.name))
    .flatMap(tournament => {
      const league = hofLeagueFromTournamentName(tournament.name);
      const tournamentDivisions = divisions
        .filter(d => d.tournament_id === tournament.id)
        .slice()
        .sort((a, b) => {
          const rankA = getHallOfFameDivisionSortRank(a.name);
          const rankB = getHallOfFameDivisionSortRank(b.name);
          if (rankA !== rankB) return rankA - rankB;
          return (a.name || '').localeCompare(b.name || '', 'es');
        });

      return tournamentDivisions
        .map(division => {
          const winner = getHallOfFameWinnerForDivision(tournament.id, division.id);
          if (!winner) return null;

          return {
            tournamentId: tournament.id,
            tournamentName: tournament.name,
            tournamentEndDate: tournament.end_date || tournament.start_date || '',
            year: hofYearFromTournament(tournament.name, tournament.end_date, tournament.start_date),
            league,
            divisionId: division.id,
            divisionName: division.name,
            divisionKey: hofDivisionKey(tournament.name, division.name),
            divisionLabel: hofDivisionLabel(tournament.name, division.name),
            winnerId: winner.id,
            winnerName: winner.name || '—',
            winnerAvatar: ('avatar_url' in winner ? winner.avatar_url : null) || null,
          } as HofEntry;
        })
        .filter(Boolean) as HofEntry[];
    });

  // Aplicar filtros (Sets vacíos = todos)
  const hallOfFameEntries = hallOfFameAllEntries
    .filter(e => hallOfFameLeagueFilter === 'all' || e.league === hallOfFameLeagueFilter)
    .filter(e => hallOfFameTournamentIds.size === 0 || hallOfFameTournamentIds.has(e.tournamentId))
    .filter(e => hallOfFameDivisionKeys.size === 0 || hallOfFameDivisionKeys.has(e.divisionKey))
    .sort((a, b) => {
      const byDate = (b.tournamentEndDate || '').localeCompare(a.tournamentEndDate || '');
      if (byDate !== 0) return byDate;
      const byTournament = a.tournamentName.localeCompare(b.tournamentName, 'es');
      if (byTournament !== 0) return byTournament;
      return getHallOfFameDivisionSortRank(a.divisionName) - getHallOfFameDivisionSortRank(b.divisionName);
    });

  // Opciones para chips de torneo (ediciones)
  const hallOfFameTournamentOptions = tournaments
    .filter(t => t.status === 'closed' || t.status === 'completed' || t.status === 'finished')
    .filter(t => !isCalibrationTournamentByName(t.name))
    .slice()
    .sort((a, b) => (b.end_date || b.start_date || '').localeCompare(a.end_date || a.start_date || ''))
    .map(t => ({ id: t.id, name: t.name, league: hofLeagueFromTournamentName(t.name) }));

  // Opciones para chips de división (canónicas, distinguen H/M)
  const hallOfFameDivisionOptions = Array.from(
    new Map(
      hallOfFameAllEntries.map(e => [e.divisionKey, { key: e.divisionKey, label: e.divisionLabel, name: e.divisionName, league: e.league }])
    ).values()
  ).sort((a, b) => {
    const ra = getHallOfFameDivisionSortRank(a.name);
    const rb = getHallOfFameDivisionSortRank(b.name);
    if (ra !== rb) return ra - rb;
    return (a.label || '').localeCompare(b.label || '', 'es');
  });

  // ── Agrupaciones para los 3 modos de vista ──
  const hofLeagueRank = (l: HofEntry['league']) => (l === 'ppc' ? 0 : l === 'wppc' ? 1 : 2);
  const hofGroupedByEdition = (() => {
    const map = new Map<string, { key: string; title: string; league: HofEntry['league']; endDate: string; entries: HofEntry[] }>();
    for (const e of hallOfFameEntries) {
      if (!map.has(e.tournamentId)) {
        map.set(e.tournamentId, { key: e.tournamentId, title: e.tournamentName, league: e.league, endDate: e.tournamentEndDate, entries: [] });
      }
      map.get(e.tournamentId)!.entries.push(e);
    }
    // Orden: PPC primero, luego WPPC, luego especiales; dentro de cada liga por fecha desc
    return Array.from(map.values()).sort((a, b) => {
      const byLeague = hofLeagueRank(a.league) - hofLeagueRank(b.league);
      if (byLeague !== 0) return byLeague;
      return (b.endDate || '').localeCompare(a.endDate || '');
    });
  })();

  const hofGroupedByDivision = (() => {
    const map = new Map<string, { key: string; title: string; league: HofEntry['league']; rank: number; entries: HofEntry[] }>();
    for (const e of hallOfFameEntries) {
      if (!map.has(e.divisionKey)) {
        map.set(e.divisionKey, { key: e.divisionKey, title: e.divisionLabel, league: e.league, rank: getHallOfFameDivisionSortRank(e.divisionName), entries: [] });
      }
      map.get(e.divisionKey)!.entries.push(e);
    }
    // dentro de cada división, ordenar por fecha desc
    for (const g of map.values()) {
      g.entries.sort((a, b) => (b.tournamentEndDate || '').localeCompare(a.tournamentEndDate || ''));
    }
    return Array.from(map.values()).sort((a, b) => (a.rank - b.rank) || a.title.localeCompare(b.title, 'es'));
  })();

  const hofGroupedByYear = (() => {
    const map = new Map<string, { key: string; title: string; entries: HofEntry[] }>();
    for (const e of hallOfFameEntries) {
      if (!map.has(e.year)) map.set(e.year, { key: e.year, title: e.year, entries: [] });
      map.get(e.year)!.entries.push(e);
    }
    for (const g of map.values()) {
      g.entries.sort((a, b) => {
        const byDate = (b.tournamentEndDate || '').localeCompare(a.tournamentEndDate || '');
        if (byDate !== 0) return byDate;
        return getHallOfFameDivisionSortRank(a.divisionName) - getHallOfFameDivisionSortRank(b.divisionName);
      });
    }
    return Array.from(map.values()).sort((a, b) => b.title.localeCompare(a.title));
  })();

  const toggleHofTournament = (id: string) => {
    setHallOfFameTournamentIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };
  const toggleHofDivision = (key: string) => {
    setHallOfFameDivisionKeys(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };
  const clearHofFilters = () => {
    setHallOfFameTournamentIds(new Set());
    setHallOfFameDivisionKeys(new Set());
    setHallOfFameLeagueFilter('all');
  };
  const selectAllHofTournaments = () => setHallOfFameTournamentIds(new Set(hallOfFameTournamentOptions.map(t => t.id)));
  const selectAllHofDivisions = () => setHallOfFameDivisionKeys(new Set(hallOfFameDivisionOptions.map(d => d.key)));
  // Nº de filtros activos (para el badge del botón desplegable)
  const hofActiveFilterCount =
    (hallOfFameLeagueFilter !== 'all' ? 1 : 0) +
    hallOfFameTournamentIds.size +
    hallOfFameDivisionKeys.size;


  if (showHallOfFameView) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-amber-100 via-yellow-50 to-emerald-100 text-slate-900">

        {/* ── Header ── */}
        <header className="bg-white shadow-lg sticky top-0 z-10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowNavMenu(v => !v)}
                  className="p-3 sm:p-2 rounded-full hover:bg-amber-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0"
                  aria-label="Abrir menú"
                >
                  <svg className="w-7 h-7 sm:w-6 sm:h-6 text-gray-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16"/>
                  </svg>
                </button>
                <img src="/ppc-logo.png" alt="PPC Logo" className="w-auto h-10 sm:h-12 md:h-14 lg:h-16 object-contain" />
                <div className="ml-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowHallOfFameView(false);
                      setSelectedTournament(null);
                      setSelectedDivision(null);
                      setSelectedPlayer(null);
                    }}
                    className="text-emerald-700 hover:text-emerald-900 font-semibold text-sm mb-0.5 flex items-center gap-1"
                  >
                    ← Volver al menú principal
                  </button>
                  <h1 className="text-2xl sm:text-3xl font-bold text-gray-800">🏆 Salón de la Fama</h1>
                </div>
              </div>
              {currentUser && (
                <div className="flex items-center gap-2 md:gap-4">
                  <button
                    type="button"
                    onClick={goToMyPlayerProfile}
                    className="min-w-0 max-w-[58vw] md:max-w-none text-right hover:opacity-80 transition hidden sm:block"
                  >
                    <p className="truncate font-semibold text-gray-800">{uiName(currentUser.name)}</p>
                    <p className="truncate text-sm text-gray-600">{currentUserLatestTournamentName}</p>
                  </button>
                  <button
                    type="button"
                    onClick={goToMyPlayerProfile}
                    className="rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 shrink-0"
                    aria-label="Ir a mi perfil"
                  >
                    <img
                      src={avatarSrc(currentUser)}
                      onError={(e) => { (e.currentTarget as HTMLImageElement).src = '/default-avatar.png'; }}
                      alt="Profile"
                      className="h-10 w-10 rounded-full object-cover ring-1 ring-gray-200 hover:opacity-90 transition"
                    />
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        {renderNavMenu()}

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">

          {/* ── Selector de modo de vista ── */}
          <div className="flex justify-center">
            <div className="inline-flex rounded-2xl bg-white border border-amber-200 shadow-sm p-1">
              {([
                { key: 'division', label: 'Por División' },
                { key: 'edition', label: 'Por Edición' },
                { key: 'year', label: 'Por Año' },
              ] as const).map(opt => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setHallOfFameViewMode(opt.key)}
                  className={`px-4 sm:px-5 py-2 rounded-xl text-sm font-semibold transition ${
                    hallOfFameViewMode === opt.key
                      ? 'bg-emerald-600 text-white shadow'
                      : 'text-slate-600 hover:bg-emerald-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* ── Filtros con chips ── */}
          <div className="rounded-2xl border border-amber-100 bg-white/80 backdrop-blur">
            {/* Cabecera desplegable */}
            <button
              type="button"
              onClick={() => setHallOfFameFiltersOpen(v => !v)}
              className="w-full flex items-center gap-3 px-4 py-3 text-left"
            >
              <svg className="w-5 h-5 text-amber-600 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 4h18M6 12h12M10 20h4" />
              </svg>
              <span className="font-semibold text-slate-700">Filtros</span>
              {hofActiveFilterCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-amber-500 text-white text-xs font-bold">
                  {hofActiveFilterCount}
                </span>
              )}
              <svg
                className={`w-5 h-5 text-slate-500 ml-auto transition-transform ${hallOfFameFiltersOpen ? 'rotate-180' : ''}`}
                viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
              </svg>
            </button>

            {/* Cuerpo desplegable */}
            {hallOfFameFiltersOpen && (
              <div className="px-4 pb-4 space-y-4 border-t border-amber-100 pt-4">
                {/* Liga */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 w-full sm:w-24">Liga</span>
                  {([
                    { key: 'all', label: 'Todas' },
                    { key: 'ppc', label: 'PPC (Hombres)' },
                    { key: 'wppc', label: 'WPPC (Mujeres)' },
                  ] as const).map(opt => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setHallOfFameLeagueFilter(opt.key)}
                      className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition ${
                        hallOfFameLeagueFilter === opt.key
                          ? (opt.key === 'wppc' ? 'bg-rose-600 text-white border-rose-600' : opt.key === 'ppc' ? 'bg-blue-600 text-white border-blue-600' : 'bg-slate-800 text-white border-slate-800')
                          : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {/* Ediciones */}
                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Ediciones</span>
                    <button type="button" onClick={selectAllHofTournaments} className="text-xs font-semibold text-amber-700 hover:text-amber-900">Todas</button>
                    <span className="text-slate-300">·</span>
                    <button type="button" onClick={() => setHallOfFameTournamentIds(new Set())} className="text-xs font-semibold text-slate-500 hover:text-slate-700">Ninguna</button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {hallOfFameTournamentOptions.map(t => {
                      const active = hallOfFameTournamentIds.has(t.id);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => toggleHofTournament(t.id)}
                          className={`px-3 py-1.5 rounded-full text-xs font-medium border transition inline-flex items-center gap-1.5 ${
                            active ? 'bg-amber-500 text-white border-amber-500' : 'bg-white text-slate-600 border-slate-200 hover:border-amber-300'
                          }`}
                        >
                          {active && <span className="text-xs">✓</span>}
                          {t.name}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Divisiones */}
                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Divisiones</span>
                    <button type="button" onClick={selectAllHofDivisions} className="text-xs font-semibold text-emerald-700 hover:text-emerald-900">Todas</button>
                    <span className="text-slate-300">·</span>
                    <button type="button" onClick={() => setHallOfFameDivisionKeys(new Set())} className="text-xs font-semibold text-slate-500 hover:text-slate-700">Ninguna</button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {hallOfFameDivisionOptions.map(d => {
                      const active = hallOfFameDivisionKeys.has(d.key);
                      return (
                        <button
                          key={d.key}
                          type="button"
                          onClick={() => toggleHofDivision(d.key)}
                          className={`px-3 py-1.5 rounded-full text-xs font-medium border transition inline-flex items-center gap-1.5 ${
                            active ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-600 border-slate-200 hover:border-emerald-300'
                          }`}
                        >
                          {active && <span className="text-xs">✓</span>}
                          {d.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {hofActiveFilterCount > 0 && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={clearHofFilters}
                      className="text-xs font-semibold text-amber-700 hover:text-amber-900 underline underline-offset-2"
                    >
                      Limpiar filtros
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* ── Contenido / empty state ── */}
          {hallOfFameEntries.length === 0 ? (
            <div className="rounded-2xl border border-amber-100 bg-white/90 p-10 text-center shadow-sm">
              <p className="text-3xl mb-3">🏆</p>
              <p className="text-slate-700 font-medium">No se encontraron campeones</p>
              <p className="text-slate-500 text-sm mt-1">Prueba a cambiar los filtros.</p>
            </div>
          ) : (
            <div className="space-y-8">
              {(hallOfFameViewMode === 'edition' ? hofGroupedByEdition
                : hallOfFameViewMode === 'division' ? hofGroupedByDivision
                : hofGroupedByYear
              ).map(group => (
                <section key={group.key}>
                  {/* Encabezado del grupo */}
                  <div className="flex items-center gap-3 mb-4">
                    {hallOfFameViewMode === 'edition' && (
                      <img
                        src={tournamentLogoSrc(group.title)}
                        alt=""
                        className="w-10 h-10 rounded-xl object-contain bg-white border border-slate-100 shadow-sm p-1"
                        onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                      />
                    )}
                    <h2 className="text-lg sm:text-xl font-bold text-slate-800">{group.title}</h2>
                    {'league' in group && (group as any).league && (group as any).league !== 'special' && (
                      <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                        (group as any).league === 'wppc' ? 'bg-rose-100 text-rose-700' : 'bg-blue-100 text-blue-700'
                      }`}>
                        {hofLeagueLabel((group as any).league)}
                      </span>
                    )}
                    <span className="ml-auto text-xs font-medium text-slate-600">
                      {group.entries.length} {group.entries.length === 1 ? 'campeón' : 'campeones'}
                    </span>
                  </div>

                  {/* Grilla de mini-tarjetas */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3 sm:gap-4">
                    {group.entries.map(entry => {
                      const dc = divisionColors(entry.divisionName, entry.league);
                      // En vista por edición mostramos la división; en las otras, el torneo
                      const subtitle = hallOfFameViewMode === 'edition' ? entry.divisionLabel : entry.tournamentName;
                      return (
                        <div
                          key={`${entry.tournamentId}-${entry.divisionId}`}
                          className={`group relative overflow-hidden rounded-2xl border bg-white shadow-[0_8px_24px_rgba(15,23,42,0.06)] transition-transform duration-200 hover:-translate-y-1 ${dc.cardBorder}`}
                        >
                          <div className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${dc.barGradient}`} />
                          <div className="relative p-3 sm:p-4 flex flex-col items-center text-center">
                            {/* Logo división + chip liga */}
                            <div className="flex items-center gap-1.5 mb-2">
                              <img
                                src={divisionLogoSrc(entry.divisionName)}
                                alt=""
                                className="w-5 h-5 object-contain"
                                onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                              />
                              {entry.league !== 'special' && (
                                <span className={`px-1.5 py-0.5 rounded text-xs font-bold leading-none ${
                                  entry.league === 'wppc' ? 'bg-rose-100 text-rose-700' : 'bg-blue-100 text-blue-700'
                                }`}>
                                  {hofLeagueLabel(entry.league)}
                                </span>
                              )}
                            </div>

                            {/* Avatar */}
                            <div className="relative w-16 h-16 sm:w-20 sm:h-20 rounded-full overflow-hidden border-2 border-white mb-2 bg-slate-100 shadow-md">
                              <div className={`absolute inset-0 rounded-full ring-2 ${dc.ringColor}`} />
                              <img
                                src={entry.winnerAvatar || '/default-avatar.png'}
                                alt={entry.winnerName}
                                onError={(e) => { (e.currentTarget as HTMLImageElement).src = '/default-avatar.png'; }}
                                className="w-full h-full object-cover"
                              />
                            </div>

                            <h4 className="text-sm font-bold text-slate-900 leading-tight line-clamp-2">
                              {uiName(entry.winnerName)}
                            </h4>
                            <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{subtitle}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
        {renderNotifs()}
      </div>
    );
  }

  function formatPendingShare(m: Match) {
    const creator = profiles.find(p => p.id === m.created_by)?.name || 'Alguien';
    const divName = divisions.find(d => d.id === m.division_id)?.name || '';
    const tName = tournaments.find(t => t.id === m.tournament_id)?.name || '';
    const dayStr = tituloFechaEs(m.date);
    const timeStr = m.time || '';
    const loc = m.location_details || locations.find(l => l.id === m.location_id)?.name || '';
    return `🎾 *${tName} – ${divName}*\n${creator} busca rival.\n📅 ${dayStr}\n🕒 ${timeStr}\n📍 ${loc}\n\n¿Te apuntas?`;
  }

  function sharePendingMatch(m: Match) {
    let msg = formatPendingShare(m);
    const siteUrl = window.location.origin;
    msg = `${msg}\n\n${siteUrl}`;
    track('act_share_match');
    safeShareOnWhatsApp(msg);
  }

  async function joinPendingMatch(m: Match) {
    if (!session?.user) {
      alert('Debes iniciar sesión.');
      return;
    }
    const uid = session.user.id;

    // 1) No puedes unirte a tu propio pendiente
    if (m.home_player_id === uid) {
      alert('No puedes unirte a tu propio aviso de partido.');
      return;
    }

    // 2) Debe seguir pendiente y sin rival asignado
    if (m.status !== 'pending') {
      alert('Este partido ya no está pendiente.');
      return;
    }
    if (m.away_player_id) {
      alert('Este partido ya tiene rival asignado.');
      return;
    }

    // 3) Bloquear si ya existe scheduled/played entre creador y quien intenta unirse
    const yaHayPartido = hasAnyMatchBetween(
      m.tournament_id,
      m.division_id,
      m.home_player_id!, // creador del pending
      uid,
      ['scheduled', 'played']
    );
    if (yaHayPartido) {
      alert('Ya existe un partido agendado o jugado entre ustedes en esta división/torneo.');
      return;
    }

    // 4) Asignar rival y pasar a scheduled
    const { error } = await supabase
      .from('matches')
      .update({
        away_player_id: uid,
        status: 'scheduled',
      })
      .eq('id', m.id);

    if (error) {
      console.error(error);
      alert('No fue posible unirse al partido. Intenta de nuevo.');
      return;
    }

    await fetchData(session.user.id);
    alert('Te uniste al partido. ¡Suerte!');

    // Fire-and-forget push notification to the match creator
    const rivalName = profiles.find(p => p.id === uid)?.name || 'Rival';
    const locationName = locations.find(l => l.id === m.location_id)?.name;
    const payload = buildMatchScheduledPayload(
      { date: m.date, time: m.time } as any,
      rivalName,
      locationName
    );
    sendPushNotification(m.home_player_id, payload.title, payload.body, payload.url, payload.actions);
  }

  function pushNotif(text: string, matchId?: string) {
    setNotifs(prev => [
      { id: `${Date.now()}_${Math.random().toString(36).slice(2,7)}`, text, matchId, at: Date.now() },
      ...prev
    ].slice(0, 5)); // máximo 5
  }

  /** Fire-and-forget push notification to a recipient */
  async function sendPushNotification(recipientId: string, title: string, body: string, url: string, actions?: Array<{ action: string; title: string; url?: string }>) {
    try {
      const { data: { session: sess } } = await supabase.auth.getSession();
      await fetch('/api/send-notification', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(sess?.access_token ? { 'Authorization': `Bearer ${sess.access_token}` } : {}),
        },
        body: JSON.stringify({ recipient_profile_id: recipientId, title, body, url, actions }),
      });
    } catch (err) {
      console.error('[Push] Failed to send notification:', err);
    }
  }

  function renderNotifs() {
    return (
      <div className="fixed right-4 bottom-4 z-[9999] space-y-2">
        {notifs.map(n => {
          const m = matches.find(mm => mm.id === n.matchId);
          return (
            <div key={n.id} className="relative bg-white shadow-xl rounded-xl p-4 w-80 border">
              <button
                className="absolute top-2 right-2 text-gray-500"
                onClick={() => setNotifs(prev => prev.filter(x => x.id !== n.id))}
                aria-label="Cerrar"
              >
                ✕
              </button>
              <div className="font-semibold mb-2">Nuevo partido “busco rival”</div>
              <div className="text-sm text-gray-700 whitespace-pre-line">{n.text}</div>
              {m && (
                <div className="mt-3 flex gap-2">
                  {/* Condición: no creador, mismo torneo/división, sigue pending y sin away */}
                  {(() => {
                    if (!m || !currentUser) return null;
                    const sameDivision = registrations.some(r =>
                      r.profile_id === currentUser.id &&
                      r.tournament_id === m.tournament_id &&
                      r.division_id === m.division_id
                    );
                    const canJoin = sameDivision &&
                                    currentUser.id !== m.created_by &&
                                    m.status === 'pending' &&
                                    !m.away_player_id;
                    return canJoin ? (
                      <button
                        onClick={() => joinPendingMatch(m)}
                        className="flex-1 bg-emerald-600 text-white py-1.5 rounded-lg hover:bg-emerald-700"
                      >
                        Unirme
                      </button>
                    ) : null;
                  })()}

                  {/* Compartir (icono WhatsApp solo) */}
                  <button
                    onClick={() => sharePendingMatch(m)}
                    className="flex-1 bg-blue-600 text-white py-1.5 rounded-lg hover:bg-blue-700 flex items-center justify-center"
                    aria-label="Compartir por WhatsApp"
                    title="Compartir por WhatsApp"
                  >
                    <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <path d="M20.52 3.48A11.9 11.9 0 0012.06 0C5.5 0 .18 5.32.18 11.89c0 2.09.55 4.12 1.6 5.93L0 24l6.36-1.72a11.77 11.77 0 005.7 1.47h.01c6.56 0 11.88-5.32 11.88-11.89 0-3.17-1.24-6.15-3.43-8.38zM12.06 21.3h-.01a9.4 9.4 0 01-4.8-1.32l-.34-.2-3.77 1.02 1.01-3.67-.22-.38a9.42 9.42 0 01-1.44-5.05c0-5.2 4.23-9.42 9.45-9.42 2.52 0 4.88.98 6.66 2.75a9.34 9.34 0 012.77 6.65c0 5.2-4.23 9.42-9.45 9.42zm5.49-7.06c-.3-.15-1.78-.88-2.06-.98-.28-.1-.48-.15-.68.15-.2.29-.78.96-1.18.93-1.18-.17-.3-.02-.46.13-.61.14-.14.29-.35.43-.52.14-.18.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.68-1.63-.93-2.23-.25-.59-.5-.52-.69-.53-.18-.01-.38-.02-.58-.02-.2 0-.53.07-.8.39-.28.3-1.05 1.02-1.05 2.48 0 1.46 1.07 2.87 1.23 3.08.15.2 2.14 3.21 5.18 4.5.73.31 1.29.49 1.73.63.73.23 1.39.2 1.92.11.59-.09 1.78-.72 2.03-1.41.25-.69.25-1.29.17-1.41-.07-.12-.27-.2-.57-.35z"/>
                    </svg>
                  </button>
                </div>

              )}
            </div>
          );
        })}
      </div>
    );
  }

 

  // ✅ Head-to-head global (ALL tournaments) desde la perspectiva de playerA
  function h2hWL(playerAId: string, playerBId: string) {
    if (!playerAId || !playerBId) return { w: 0, l: 0 };

    const playedBetween = matches.filter(m =>
      isOfficialMatchByTournamentId(m, tournaments) &&
      m.status === 'played' &&
      m.match_type !== 'friendly' &&
      (
        (m.home_player_id === playerAId && m.away_player_id === playerBId) ||
        (m.home_player_id === playerBId && m.away_player_id === playerAId)
      )
    );

    let w = 0;
    let l = 0;

    playedBetween.forEach(m => {
      const homeWins = (m.player1_sets_won ?? 0) > (m.player2_sets_won ?? 0);
      const awayWins = (m.player2_sets_won ?? 0) > (m.player1_sets_won ?? 0);

      if (!homeWins && !awayWins) return;

      const aIsHome = m.home_player_id === playerAId;

      if (aIsHome) {
        if (homeWins) w++;
        else l++;
      } else {
        if (awayWins) w++;
        else l++;
      }
    });

    return { w, l };
  }


  const shareAllScheduledMatches = () => {
    // 1) Torneos activos
    const active = tournaments.filter(t => t.status === 'active');

    // 2) Orden WPPC → PPC → PPC Cup (por nombre)
    const orderTournament = (t: Tournament) => {
      const n = (t.name || '').toLowerCase();
      if (n.includes('wppc')) return 0;
      if (n.includes('ppc cup')) return 2;
      return 1; // PPC (hombres) por defecto
    };

    const ordered = [...active].sort((a, b) => orderTournament(a) - orderTournament(b));

    // 3) Partido agendado desde hoy en adelante, agrupado por torneo
    const blocks: string[] = [];

    ordered.forEach(t => {
      const all = matches
        .filter(m =>
          m.tournament_id === t.id &&
          m.status === 'scheduled' &&
          m.match_type !== 'friendly' &&
          m.home_player_id && m.away_player_id &&
          isTodayOrFuture(m.date)
        )
        .sort((a, b) => parseYMDLocal(a.date).getTime() - parseYMDLocal(b.date).getTime());

      if (all.length === 0) return; // no mostramos torneo sin partidos

      // Agrupar por fecha (misma lógica tuya)
      const grouped = all.reduce((acc, match) => {
        const key = dateKey(match.date);
        (acc[key] ||= []).push(match);
        return acc;
      }, {} as Record<string, Match[]>);

      // Construir bloque del torneo
      let msg = `*${t.name}*\n\n`;

      Object.keys(grouped).sort().forEach(date => {
        msg += `*${tituloFechaEs(date)}*\n`;
        grouped[date].forEach(m => {
          const p1 = displayNameForShare(m.home_player_id);
          const p2 = displayNameForShare(m.away_player_id ?? '');

          const divName = divisions.find(d => d.id === m.division_id)?.name || '';
          const icon = divisionIcon(divName);

          const { w, l } = h2hWL(m.home_player_id, m.away_player_id ?? '');
          const playoffLabel = m.phase === 'finals_main' && m.knockout_round === 'SF' ? ' [Semi]'
            : m.phase === 'finals_main' && m.knockout_round === 'F' ? ' [Final]'
            : m.phase === 'finals_repechage' ? ' [Repechaje]'
            : '';
          msg += `• ${p1} vs ${p2} (${w}-${l}) ${icon}${playoffLabel}\n`;
        });
        msg += '\n';
      });

      blocks.push(msg.trimEnd());
    });

    if (blocks.length === 0) return alert('No hay partidos programados para compartir');

    const siteUrl = window.location.origin;
    const finalMsg = blocks.join('\n\n') + `\n\n${siteUrl}`;

    safeShareOnWhatsApp(finalMsg);
  };



  const copyTableToClipboard = () => {
    const active = tournaments.filter(t => t.status === 'active');

    const orderTournament = (t: Tournament) => {
      const n = (t.name || '').toLowerCase();
      if (n.includes('wppc')) return 0;
      if (n.includes('ppc cup')) return 2;
      return 1;
    };

    const ordered = [...active].sort((a, b) => orderTournament(a) - orderTournament(b));
    const blocks: string[] = [];

    ordered.forEach(t => {
      const all = matches
        .filter(m =>
          m.tournament_id === t.id &&
          m.status === 'scheduled' &&
          m.match_type !== 'friendly' &&
          m.home_player_id && m.away_player_id &&
          isTodayOrFuture(m.date)
        )
        .sort((a, b) => parseYMDLocal(a.date).getTime() - parseYMDLocal(b.date).getTime());

      if (all.length === 0) return;

      const grouped = all.reduce((acc, match) => {
        const key = dateKey(match.date);
        (acc[key] ||= []).push(match);
        return acc;
      }, {} as Record<string, Match[]>);

      let msg = `*${t.name}*\n\n`;

      Object.keys(grouped).sort().forEach(date => {
        msg += `*${tituloFechaEs(date)}*\n`;
        grouped[date].forEach(m => {
          const p1 = displayNameForShare(m.home_player_id);
          const p2 = displayNameForShare(m.away_player_id ?? '');
          const divName = divisions.find(d => d.id === m.division_id)?.name || '';
          const icon = divisionIcon(divName);
          const { w, l } = h2hWL(m.home_player_id, m.away_player_id ?? '');
          const playoffLabel = m.phase === 'finals_main' && m.knockout_round === 'SF' ? ' [Semi]'
            : m.phase === 'finals_main' && m.knockout_round === 'F' ? ' [Final]'
            : m.phase === 'finals_repechage' ? ' [Repechaje]'
            : '';
          msg += `• ${p1} vs ${p2} (${w}-${l}) ${icon}${playoffLabel}\n`;
        });
        msg += '\n';
      });

      blocks.push(msg.trimEnd());
    });

    if (blocks.length === 0) return alert('No hay partidos programados para copiar');

    const siteUrl = window.location.origin;
    const finalMsg = blocks.join('\n\n') + `\n\n${siteUrl}`;

    navigator.clipboard.writeText(finalMsg).then(() => {
      alert('Lista de partidos copiada al portapapeles!');
    }).catch(err => {
      console.error('Failed to copy text: ', err);
      alert('No se pudo copiar la lista.');
    });
  };

  const handleAddMatch = async (e: React.FormEvent) => {
    e.preventDefault();

    // 1) Validación sets
    const validSets = newMatch.sets.filter(s =>
      s.score1 !== '' && s.score2 !== '' &&
      !isNaN(parseInt(s.score1)) && !isNaN(parseInt(s.score2))
    );
    if (validSets.length === 0) {
      alert('Porfavor ingresa al menos un set con puntajes válidos.');
      return;
    }

    // 2) Validación jugadores (IDs)
    const player1Id = newMatch.player1;
    const player2Id = newMatch.player2;
    if (!player1Id) {
      alert('Selecciona el Jugador 1');
      return;
    }

    // Asegura que existan en la división actual (o cross-division para calibraciones)
    const playersInDiv = getDivisionPlayers(selectedDivision!.id, selectedTournament!.id);
    const isValidP1 = playersInDiv.some(p => p.id === player1Id);
    const isValidP2 = playersInDiv.some(p => p.id === player2Id);

    if (crossDivisionMode && isCalibrationTournamentByName(selectedTournament!.name)) {
      // In cross-division calibration: at least P1 must be in the calibration division
      if (!isValidP1 && !isValidP2) {
        alert('Al menos uno de los jugadores debe pertenecer a la división de calibración.');
        return;
      }
    } else {
      if (!isValidP1 || !isValidP2) {
        alert('Jugadores no se encuentran dentro de la división/torneo seleccionados.');
        return;
      }
    }

    // 3) IDs de torneo/división desde la vista actual (no por nombre)
    const tournamentId = selectedTournament!.id;
    const divisionId   = selectedDivision!.id;

    // 4) Location opcional
    let locationId: string | null = null;
    if (newMatch.location) {
      const loc = locations.find(l => l.name === newMatch.location);
      locationId = loc?.id || null;
    }

    // 5) Cálculos de sets y games
    let p1SetsWon = 0, p2SetsWon = 0, p1Games = 0, p2Games = 0;
    newMatch.sets.forEach(s => {
      const a = parseInt(s.score1), b = parseInt(s.score2);
      if (!isNaN(a) && !isNaN(b)) {
        if (a > b) p1SetsWon++; else if (b > a) p2SetsWon++;
        p1Games += a; p2Games += b;
      }
    });

    // 6) Pintas (usa string -> number)
    const pints = newMatch.hadPint ? Number(newMatch.pintsCount) : 0;

    setLoading(true);
    try {

      const dup = !friendlyMode && await alreadyPlayedBetween(tournamentId, divisionId, player1Id, player2Id);
      if (dup) {
        alert('Ya existe un resultado entre estos dos jugadores en esta división/torneo. Edita el existente en lugar de crear uno nuevo.');
        setLoading(false);
        return;
      }
      // 7) Insert del match
      /** Buscar un match SCHEDULED o PENDING entre estos jugadores (independiente del orden) */
      const existing = matches.find(m =>
        m.tournament_id === tournamentId &&
        m.division_id === divisionId &&
        (m.status === 'scheduled' || m.status === 'pending') &&
        (
          (m.home_player_id === player1Id && m.away_player_id === player2Id) ||
          (m.home_player_id === player2Id && m.away_player_id === player1Id)
        )
      );

      let matchId: string;

      if (existing) {
        // Mapear los totales de sets/games a "home/away" del match existente
        const p1IsHome = existing.home_player_id === player1Id;

        const homeSetsWon = p1IsHome ? p1SetsWon : p2SetsWon;
        const awaySetsWon = p1IsHome ? p2SetsWon : p1SetsWon;
        const homeGames   = p1IsHome ? p1Games   : p2Games;
        const awayGames   = p1IsHome ? p2Games   : p1Games;

        // 7-a) UPDATE del match existente -> played + totales + pintas
        const { data: updated, error: upErr } = await supabase
          .from('matches')
          .update({
            status: 'played',
            // totales orientados a home/away del match existente
            player1_sets_won: homeSetsWon,
            player2_sets_won: awaySetsWon,
            player1_games_won: homeGames,
            player2_games_won: awayGames,
            // pintas (si marcaste hadPint lo aplicamos simétrico como venías haciendo)
            player1_had_pint: newMatch.hadPint,
            player2_had_pint: newMatch.hadPint,
            player1_pints: newMatch.hadPint ? Number(newMatch.pintsCount) : 0,
            player2_pints: newMatch.hadPint ? Number(newMatch.pintsCount) : 0,
            // opcional: guarda location_details si lo llenaron aquí
            location_id: locationId,
            location_details: newMatch.location_details || existing.location_details,
          })
          .eq('id', existing.id)
          .select()
          .single();

        if (upErr) throw upErr;
        matchId = updated.id;

        // 8-a) Borrar sets previos y reinsertar según los nuevos scores
        const { error: delErr } = await supabase.from('match_sets').delete().eq('match_id', matchId);
        if (delErr) throw delErr;

        for (let i = 0; i < newMatch.sets.length; i++) {
          const s = newMatch.sets[i];
          if (s.score1 !== '' && s.score2 !== '') {
            const a = parseInt(s.score1, 10);
            const b = parseInt(s.score2, 10);
            // Orientamos los juegos del set a home/away del match EXISTENTE
            const homeGamesSet = p1IsHome ? a : b;
            const awayGamesSet = p1IsHome ? b : a;

            const { error: setErr } = await supabase.from('match_sets').insert({
              match_id: matchId,
              set_number: i + 1,
              p1_games: homeGamesSet,
              p2_games: awayGamesSet,
            });
            if (setErr) throw setErr;
          }
        }
      } else {
        // === Flujo original: no existe scheduled/pending -> crear match PLAYED nuevo ===
        const { data: matchData, error: matchError } = await supabase
          .from('matches')
          .insert({
            tournament_id: tournamentId,
            division_id: divisionId,
            date: newMatch.date || new Date().toISOString().split('T')[0],
            time: newMatch.time,
            location_id: locationId,
            location_details: newMatch.location_details,
            status: 'played',
            home_player_id: player1Id,
            away_player_id: player2Id,
            player1_sets_won: p1SetsWon,
            player2_sets_won: p2SetsWon,
            player1_games_won: p1Games,
            player2_games_won: p2Games,
            player1_had_pint: newMatch.hadPint,
            player2_had_pint: newMatch.hadPint,
            player1_pints: newMatch.hadPint ? Number(newMatch.pintsCount) : 0,
            player2_pints: newMatch.hadPint ? Number(newMatch.pintsCount) : 0,
            created_by: session?.user.id,
            created_at: new Date().toISOString(),
            match_type: friendlyMode ? 'friendly' : 'official',
          })
          .select()
          .single();
        if (matchError) throw matchError;

        matchId = matchData.id;

        for (let i = 0; i < newMatch.sets.length; i++) {
          const s = newMatch.sets[i];
          if (s.score1 !== '' && s.score2 !== '') {
            const { error: setErr } = await supabase.from('match_sets').insert({
              match_id: matchId,
              set_number: i + 1,
              p1_games: parseInt(s.score1, 10),
              p2_games: parseInt(s.score2, 10),
            });
            if (setErr) throw setErr;
          }
        }
      }

      await loadInitialData(session?.user.id);
      await fetchTournamentsAndDivisions();
      setNewMatch(prev => ({
        ...prev,
        player1: '',
        player2: '',
        sets: [{ score1: '', score2: '' }],
        hadPint: false,
        pintsCount: 1,
        location: '',
        date: '',
        time: ''
      }));
      setSelectedMatchForResult(null);
      track('act_submit_result');

      // 🔹 Advance winner in brackets if this is a playoff or knockout match
      const playedMatch = existing || matches.find(m => m.id === matchId);
      if (playedMatch && (selectedTournament?.format === 'knockout' || playedMatch.phase === 'finals_main')) {
        await advanceWinner(
          {
            ...playedMatch,
            status: 'played',
            player1_sets_won: existing ? (existing.home_player_id === player1Id ? p1SetsWon : p2SetsWon) : p1SetsWon,
            player2_sets_won: existing ? (existing.home_player_id === player1Id ? p2SetsWon : p1SetsWon) : p2SetsWon,
          } as Match,
          supabase
        );
      }

      alert('Match result added successfully!');

      // Fire-and-forget push notification for result loaded
      {
        const actorId = session?.user.id;
        const matchObj = { home_player_id: player1Id, away_player_id: player2Id, division_id: divisionId } as any;
        const isActorPlayer = actorId === player1Id || actorId === player2Id;
        const setsData = newMatch.sets
          .filter(s => s.score1 !== '' && s.score2 !== '')
          .map((s, i) => ({ id: '', match_id: matchId, set_number: i + 1, p1_games: parseInt(s.score1, 10), p2_games: parseInt(s.score2, 10) }));
        const winnerId = p1SetsWon > p2SetsWon ? player1Id : player2Id;

        if (isActorPlayer) {
          // Player submitted result → notify the other player only
          const recipientId = determineRecipient(matchObj, actorId!);
          if (recipientId) {
            const rivalName = profiles.find(p => p.id === actorId)?.name || 'Rival';
            const winnerDisplayName = profiles.find(p => p.id === winnerId)?.name || 'Rival';
            const resultPayload = buildResultLoadedPayload(
              { ...matchObj, player1_sets_won: p1SetsWon, player2_sets_won: p2SetsWon } as any,
              setsData,
              rivalName,
              winnerId,
              winnerDisplayName
            );
            sendPushNotification(recipientId, resultPayload.title, resultPayload.body, resultPayload.url);
          }
        } else {
          // Admin submitted result → notify BOTH players
          const p1Name = profiles.find(p => p.id === player1Id)?.name || 'Rival';
          const p2Name = profiles.find(p => p.id === player2Id)?.name || 'Rival';
          const winnerDisplayName = profiles.find(p => p.id === winnerId)?.name || 'Rival';
          const payloadForP1 = buildResultLoadedPayload(
            { ...matchObj, player1_sets_won: p1SetsWon, player2_sets_won: p2SetsWon } as any,
            setsData,
            p2Name,
            winnerId,
            winnerDisplayName
          );
          const payloadForP2 = buildResultLoadedPayload(
            { ...matchObj, player1_sets_won: p1SetsWon, player2_sets_won: p2SetsWon } as any,
            setsData,
            p1Name,
            winnerId,
            winnerDisplayName
          );
          sendPushNotification(player1Id, payloadForP1.title, payloadForP1.body, payloadForP1.url);
          sendPushNotification(player2Id, payloadForP2.title, payloadForP2.body, payloadForP2.url);
        }
      }
    } catch (err: any) {
      setError(err.message);
      alert(`Error adding match: ${err.message}`);
      console.error('Match creation error:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleScheduleMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!newMatch.player1 || !newMatch.date) {
      return alert('Por favor completa todos los campos requeridos.');
    }

    const locationId = locations.find(l => l.name === newMatch.location)?.id || null;
    // --- Lógica añadida para determinar el bloque horario ---
    const hour = parseInt(newMatch.time.split(':')[0], 10);
    let timeBlock = null;
    if (hour >= 7 && hour < 12) {
      timeBlock = 'Morning';
    } else if (hour >= 12 && hour < 18) {
      timeBlock = 'Afternoon';
    } else if (hour >= 18 && hour < 23) {
      timeBlock = 'Evening';
    }
    // --- Fin de la lógica añadida ---

    const status = newMatch.player2 ? 'scheduled' : 'pending';

    try {
      setLoading(true);
      const { error } = await supabase.from('matches').insert({
        tournament_id: selectedTournament!.id,
        division_id: selectedDivision!.id,
        date: newMatch.date,
        time: newMatch.time || null, // Guarda la hora manual (ej: "19:30")
        time_block: timeBlock, // Guarda el bloque calculado (ej: "Evening")
        location_id: locationId || null,
        location_details: newMatch.location_details || null,
        status,
        home_player_id: newMatch.player1,
        away_player_id: newMatch.player2 || null,
        created_by: session?.user.id,
        match_type: friendlyMode ? 'friendly' : 'official',
      });
      if (error) throw error;

      await fetchData(session?.user.id);
      track('act_schedule_match');
      alert(status === 'scheduled' ? 'Match scheduled!' : 'Match published as pending!');

      // Fire-and-forget push notification when match is scheduled with both players
      if (status === 'scheduled' && newMatch.player2) {
        const actorId = session?.user.id;
        const isActorPlayer = actorId === newMatch.player1 || actorId === newMatch.player2;
        const rivalForP1 = profiles.find(p => p.id === newMatch.player2)?.name || 'Rival';
        const rivalForP2 = profiles.find(p => p.id === newMatch.player1)?.name || 'Rival';
        const locationName = locations.find(l => l.name === newMatch.location)?.name || newMatch.location_details || undefined;

        if (isActorPlayer) {
          // Player scheduled → notify the other player only
          const recipientId = determineRecipient(
            { home_player_id: newMatch.player1, away_player_id: newMatch.player2 } as any,
            actorId!
          );
          if (recipientId) {
            const rivalName = profiles.find(p => p.id === actorId)?.name || 'Rival';
            const payload = buildMatchScheduledPayload(
              { date: newMatch.date, time: newMatch.time } as any,
              rivalName,
              locationName
            );
            sendPushNotification(recipientId, payload.title, payload.body, payload.url, payload.actions);
          }
        } else {
          // Admin scheduled → notify BOTH players
          const payloadForP1 = buildMatchScheduledPayload(
            { date: newMatch.date, time: newMatch.time } as any,
            rivalForP1,
            locationName
          );
          const payloadForP2 = buildMatchScheduledPayload(
            { date: newMatch.date, time: newMatch.time } as any,
            rivalForP2,
            locationName
          );
          sendPushNotification(newMatch.player1, payloadForP1.title, payloadForP1.body, payloadForP1.url, payloadForP1.actions);
          sendPushNotification(newMatch.player2, payloadForP2.title, payloadForP2.body, payloadForP2.url, payloadForP2.actions);
        }
      }
      
      setNewMatch(prev => ({ ...prev, player1: '', player2: '', location_details: '', date: '', time: '' }));
    } catch (err: any) {
      alert(`Error scheduling match: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };


  async function alreadyPlayedBetween(
    tournamentId: string,
    divisionId: string,
    p1: string,
    p2: string
  ): Promise<boolean> {
    const { data, error } = await supabase
      .from('matches')
      .select('id')
      .eq('tournament_id', tournamentId)
      .eq('division_id', divisionId)
      .eq('status', 'played')
      .or(
        `and(home_player_id.eq.${p1},away_player_id.eq.${p2}),and(home_player_id.eq.${p2},away_player_id.eq.${p1})`
      )
      .limit(1);

    if (error) throw error;
    return (data?.length ?? 0) > 0;
  }


  // ¿Existe ya partido entre dos jugadores en este torneo/división con alguno de estos estados?
  function hasAnyMatchBetween(
    tournamentId: string,
    divisionId: string,
    a: string,
    b: string,
    statuses: Array<Match['status']> = ['scheduled','played'] // bloqueamos "agendado" y "jugado"
  ) {
    if (!a || !b) return false;
    return matches.some(m => {
      const h = getMatchHomeId(m);
      const aw = getMatchAwayId(m);

      return (
        m.tournament_id === tournamentId &&
        m.division_id === divisionId &&
        statuses.includes(m.status as any) &&
        h != null &&
        aw != null &&
        ((h === a && aw === b) || (h === b && aw === a))
      );
    });
  }

  // Lista de rivales elegibles para "playerId" (oculta con quienes ya hay scheduled/played)
  function eligibleOpponentsFor(
    playerId: string,
    divisionId: string,
    tournamentId: string
  ): Profile[] {
    const players = getDivisionPlayers(divisionId, tournamentId);
    return players.filter(p =>
      p.id !== playerId &&
      !hasAnyMatchBetween(tournamentId, divisionId, playerId, p.id, ['scheduled','played'])
    );
  }


  const addSet = () => {
    setNewMatch(prev => ({
      ...prev,
      sets: [...prev.sets, { score1: '', score2: '' }]
    }));
  };

  const removeSet = (index: number) => {
    if (newMatch.sets.length > 1) {
      const newSets = newMatch.sets.filter((_, i) => i !== index);
      setNewMatch(prev => ({ ...prev, sets: newSets }));
    }
  };

  const updateSetScore = (index: number, field: 'score1' | 'score2', value: string) => {
    const newSets = [...newMatch.sets];
    newSets[index][field] = value;
    setNewMatch(prev => ({ ...prev, sets: newSets }));
  };

  const getDivisionPlayers = (divisionId: string, tournamentId: string): Profile[] => {
    if (!divisionId || !tournamentId) return [];

    const divisionRegistrations = registrations.filter(r =>
      r.division_id === divisionId && r.tournament_id === tournamentId
    );

    const players: Profile[] = [];

    divisionRegistrations.forEach(reg => {
      // 1) Jugador real (profiles)
      if (reg.profile_id) {
        const p = profiles.find(x => x.id === reg.profile_id);
        if (p) players.push(p);
        return;
      }

      // 2) Jugador histórico (historic_players)
      if (reg.historic_player_id) {
        const h = historicPlayers.find(x => x.id === reg.historic_player_id);
        if (!h) return;

        // “Disfrazamos” historic como Profile mínimo para no romper la UI
        players.push({
          id: h.id,
          name: h.name,
          role: 'historic',
          created_at: h.created_at,
          email: h.email ?? undefined,
          avatar_url: h.avatar_url ?? undefined,
        });
      }
    });

    // Evitar duplicados por seguridad
    const unique = new Map<string, Profile>();
    players.forEach(p => unique.set(p.id, p));
    return Array.from(unique.values());
  };

    const getRegistrationForPlayer = (
      tournamentId: string,
      divisionId: string,
      playerId: string
    ) => {
      return registrations.find(r =>
        r.tournament_id === tournamentId &&
        r.division_id === divisionId &&
        (
          r.profile_id === playerId ||
          r.historic_player_id === playerId
        )
      );
    };

    const isPlayerActiveInDivision = (
      tournamentId: string,
      divisionId: string,
      profileId: string
    ) => {
      return (getRegistrationForPlayer(tournamentId, divisionId, profileId)?.status ?? 'active') === 'active';
    };

    const getActiveDivisionPlayers = (divisionId: string, tournamentId: string): Profile[] => {
      return getDivisionPlayers(divisionId, tournamentId).filter(p =>
        isPlayerActiveInDivision(tournamentId, divisionId, p.id)
      );
    };

    // Obtiene TODOS los jugadores de TODAS las divisiones de un torneo (para calibraciones cross-division)
    const getAllTournamentPlayers = (tournamentId: string): Profile[] => {
      const tournamentDivisions = divisions.filter(d => d.tournament_id === tournamentId);
      const unique = new Map<string, Profile>();
      tournamentDivisions.forEach(div => {
        const players = getDivisionPlayers(div.id, tournamentId);
        players.forEach(p => unique.set(p.id, p));
      });
      return Array.from(unique.values());
    };

    // Obtiene el nombre de la división de un jugador en un torneo
    const getPlayerDivisionInTournament = (playerId: string, tournamentId: string): string | null => {
      const reg = registrations.find(r =>
        r.tournament_id === tournamentId &&
        (r.profile_id === playerId || r.historic_player_id === playerId)
      );
      if (!reg) return null;
      return divisions.find(d => d.id === reg.division_id)?.name ?? null;
    };

    const isMatchBetweenActivePlayers = (
      m: Match,
      tournamentId: string,
      divisionId: string
    ) => {
      const h = getMatchHomeId(m);
      const a = getMatchAwayId(m);
      if (!h || !a) return false;

      return (
        isPlayerActiveInDivision(tournamentId, divisionId, h) &&
        isPlayerActiveInDivision(tournamentId, divisionId, a)
      );
    };

  const getDivisionMatches = (divisionId: string, tournamentId: string) => {
    if (!divisionId || !tournamentId) return [];
    
    return matches.filter(match => 
      match.division_id === divisionId && 
      match.tournament_id === tournamentId
    );
  };

  const getScheduledMatches = (divisionId: string, tournamentId: string) => {
    if (!divisionId || !tournamentId) return [];
    
    return matches.filter(match => 
      match.division_id === divisionId && 
      match.tournament_id === tournamentId &&
      match.status === 'scheduled' &&
      isTodayOrFuture(match.date)
    );
  };

  const getHeadToHeadResult = (divisionId: string, tournamentId: string, playerAId: string, playerBId: string) => {
    const divisionMatches = getDivisionMatches(divisionId, tournamentId)
      .filter(m => isOfficialMatchByTournamentId(m, tournaments));

    const h2hMatches = divisionMatches.filter(match => {
      const h = getMatchHomeId(match);
      const aw = getMatchAwayId(match);
      return (
        h != null &&
        aw != null &&
        ((h === playerAId && aw === playerBId) || (h === playerBId && aw === playerAId))
      );
    });

    if (h2hMatches.length === 0) return null;

    let playerAWins = 0;
    let playerBWins = 0;

    h2hMatches.forEach(match => {
      if (getMatchHomeId(match) === playerAId) {
        if (match.player1_sets_won > match.player2_sets_won) playerAWins++;
        else playerBWins++;
      } else {
        if (match.player2_sets_won > match.player1_sets_won) playerAWins++;
        else playerBWins++;
      }
    });

    return {
      winner: playerAWins > playerBWins ? playerAId : playerBId,
      playerAWins,
      playerBWins
    };
  };

  function computeStandingsFromPlayedMatches(
    played: Match[],
    tournamentId: string,
    divisionId: string
  ): Standings[] {
    const map = new Map<string, Standings>();

    const ensure = (id: string) => {
      if (!map.has(id)) {
        map.set(id, {
          profile_id: id, // usamos el mismo campo, aunque sea historic
          tournament_id: tournamentId,
          division_id: divisionId,
          wins: 0,
          losses: 0,
          sets_won: 0,
          sets_lost: 0,
          games_won: 0,
          games_lost: 0,
          set_diff: 0,
          pints: 0,
          points: 0,
        });
      }
      return map.get(id)!;
    };

    for (const m of played) {
      const h = getMatchHomeId(m);
      const aw = getMatchAwayId(m);
      if (!h || !aw) continue;

      const home = ensure(h);
      const away = ensure(aw);

      // sets/games (home = player1, away = player2)
      home.sets_won += m.player1_sets_won || 0;
      home.sets_lost += m.player2_sets_won || 0;
      home.games_won += m.player1_games_won || 0;
      home.games_lost += m.player2_games_won || 0;

      away.sets_won += m.player2_sets_won || 0;
      away.sets_lost += m.player1_sets_won || 0;
      away.games_won += m.player2_games_won || 0;
      away.games_lost += m.player1_games_won || 0;

      // pintas
      home.pints += m.player1_pints || 0;
      away.pints += m.player2_pints || 0;

      // W/L + points (sin empates en tenis)
      if (m.player1_sets_won > m.player2_sets_won) {
        home.wins += 1;
        away.losses += 1;
        home.points += 3;
      } else {
        away.wins += 1;
        home.losses += 1;
        away.points += 3;
      }
    }

    // set diff
    for (const s of map.values()) {
      s.set_diff = (s.sets_won || 0) - (s.sets_lost || 0);
    }

    return Array.from(map.values());
  }


  function compareByRules(
    a: { profile_id: string; points: number; sets_won: number; sets_lost: number; games_won: number; games_lost: number },
    b: { profile_id: string; points: number; sets_won: number; sets_lost: number; games_won: number; games_lost: number },
    divisionId: string,
    tournamentId: string
  ) {
    // 1) Puntos
    if (b.points !== a.points) return b.points - a.points;

    // 2) Diferencia de sets (DS)
    const aSetDiff = a.sets_won - a.sets_lost;
    const bSetDiff = b.sets_won - b.sets_lost;
    if (bSetDiff !== aSetDiff) return bSetDiff - aSetDiff;

    // 3) Head-to-Head (si hay al menos un partido entre ellos)
    const h2h = getHeadToHeadResult(divisionId, tournamentId, a.profile_id, b.profile_id);
    if (h2h && h2h.playerAWins !== h2h.playerBWins) {
      return h2h.winner === a.profile_id ? -1 : 1;
    }

    // 4) Nombre (estable)
    const aName = profiles.find(p => p.id === a.profile_id)?.name || '';
    const bName = profiles.find(p => p.id === b.profile_id)?.name || '';
    return aName.localeCompare(bName);
  }

  const getPlayerMatches = (divisionId: string, tournamentId: string, playerId: string) => {
    if (!divisionId || !tournamentId || !playerId) {
      return { played: [] as Match[], scheduled: [] as Match[], upcoming: [] as Profile[] };
    }

    const divisionMatches = getDivisionMatches(divisionId, tournamentId);
    const scheduled = getScheduledMatches(divisionId, tournamentId);

    const isPlayerInMatch = (match: Match, pid: string) => {
      const h = getMatchHomeId(match);
      const a = getMatchAwayId(match);
      return h === pid || a === pid;
    };

    const didPlayOpponent = (match: Match, pid: string, oppId: string) => {
      const h = getMatchHomeId(match);
      const a = getMatchAwayId(match);
      return (h === pid && a === oppId) || (h === oppId && a === pid);
    };

    const playerMatches = {
      played: divisionMatches.filter(match =>
        isPlayerInMatch(match, playerId) &&
        match.status === 'played'
      ),
      scheduled: scheduled.filter(match =>
        isPlayerInMatch(match, playerId) &&
        match.status === 'scheduled'
      )
    };

    const players = getDivisionPlayers(divisionId, tournamentId);
    const opponents = players.filter(player => player.id !== playerId);

    const upcoming = opponents.filter(opponent => {
      return !playerMatches.played.some(match => didPlayOpponent(match, playerId, opponent.id))
        && !playerMatches.scheduled.some(match => didPlayOpponent(match, playerId, opponent.id));
    });

    return { ...playerMatches, upcoming };
  };

  // ✅ Global (ALL tournaments/divisions) matches for a player
  const getPlayerMatchesAll = (playerId: string) => {
    if (!playerId) {
      return { played: [] as Match[], scheduled: [] as Match[] };
    }

    const played = matches
      .filter(m =>
        isOfficialMatchByTournamentId(m, tournaments) &&
        m.status === 'played' &&
        (m.home_player_id === playerId || m.away_player_id === playerId)
      )
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.time || '').localeCompare(a.time || ''));

    const scheduled = matches
      .filter(m =>
        isOfficialMatchByTournamentId(m, tournaments) &&
        (m.status === 'scheduled' || m.status === 'pending') &&
        (m.home_player_id === playerId || m.away_player_id === playerId || m.created_by === playerId)
      )
      .sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.time || '').localeCompare(b.time || ''));

    return { played, scheduled };
  };

  // ✅ Names for tournament/division from IDs (used in history + H2H rows)
  const getTournamentNameById = (id?: string | null) =>
    tournaments.find(t => t.id === id)?.name ?? '—';

  const getDivisionNameById = (id?: string | null) =>
    divisions.find(d => d.id === id)?.name ?? '';

  const getDivisionHighlights = (divisionName: string, tournamentName: string) => {
    if (tournamentName.includes('PPC Cup')) {
      const highlights: Record<string, string> = {
        'Elite': 'Los mejores jugadores compitiendo por el título de la PPC Cup.',
        'Standard': 'Jugadores intermedios poniendo a prueba sus habilidades en formato copa.',
        'Beginner': 'Nuevos jugadores viviendo su primera experiencia competitiva en la copa.'
      };
      return highlights[divisionName] || 'División emocionante con jugadores apasionados.';
    }
    
    const highlights: Record<string, string> = {
      'Oro': 'Los mejores jugadores del torneo, con saques potentes y juego agresivo desde el fondo.',
      'Plata': 'Jugadores de alto nivel con un juego completo y gran espíritu competitivo.',
      'Bronce': 'Jugadores sólidos que mejoran rápidamente con buenos fundamentos y consistencia.',
      'Cobre': 'Jugadores en desarrollo con gran potencial y pasión por el tenis.',
      'Hierro': 'Nuevos jugadores y entusiastas aprendiendo el juego con dedicación y energía.'
    };
    return highlights[divisionName] || 'División emocionante con jugadores apasionados.';
  };

  const getNearbyCourts = () => {
    return [
      { id: 1, name: "Central Park Tennis Courts", distance: "0.5 miles", rating: 4.8, type: "Public" },
      { id: 2, name: "Riverside Sports Complex", distance: "1.2 miles", rating: 4.5, type: "Private" },
      { id: 3, name: "University Tennis Center", distance: "2.1 miles", rating: 4.7, type: "Semi-Private" },
      { id: 4, name: "Green Valley Racquet Club", distance: "3.0 miles", rating: 4.9, type: "Private" },
      { id: 5, name: "Community Sports Park", distance: "1.8 miles", rating: 4.3, type: "Public" }
    ];
  };

  const toggleLocation = (location: string) => {
    setNewUser(prev => ({
      ...prev,
      locations: prev.locations.includes(location)
        ? prev.locations.filter(loc => loc !== location)
        : [...prev.locations, location]
    }));
  };

  const toggleAvailability = (day: string, timeSlot: string) => {
    setNewUser(prev => ({
      ...prev,
      availability: {
        ...prev.availability,
        [day]: prev.availability[day]?.includes(timeSlot)
          ? prev.availability[day].filter(slot => slot !== timeSlot)
          : [...(prev.availability[day] || []), timeSlot]
      }
    }));
  };

  const toggleTournament = (tournament: string) => {
    setNewUser(prev => ({
      ...prev,
      tournaments: prev.tournaments.includes(tournament)
        ? prev.tournaments.filter(t => t !== tournament)
        : [...prev.tournaments, tournament]
    }));
  };


  // FUNCIÓN PARA EL FORMULARIO DE REGISTRO
  const handleProfilePicUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const target = e.target;
    if (!target || !target.files) return;
    const file = target.files[0];
    if (!file) return;

    // Limit: 10MB before reading into memory
    if (file.size > 10 * 1024 * 1024) {
      alert('La imagen es demasiado pesada (máx 10MB). Intenta con una foto más liviana.');
      target.value = '';
      return;
    }

    try {
      const original = await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result as string);
        r.onerror = reject;
        r.readAsDataURL(file);
      });

      const resized = await resizeImage(original, 400);
      setPendingAvatarPreview(resized);
      setNewUser(prev => ({ ...prev, profilePic: resized }));
    } catch (err) {
      console.error('Image resize error:', err);
      alert('No se pudo procesar la imagen. Intenta con otro archivo.');
    }
  };

  const visibleTournaments = [...tournaments]
    // 🔹 mostrar solo torneos vivos (por ahora: activos o próximos)
    .filter(t => (t.status === 'active' || t.status === 'upcoming') && (!HIDDEN_TOURNAMENT_IDS.includes(t.id) || currentUser?.role === 'admin'))
    .sort((a, b) => {
      // 0 arriba, 999 abajo (Calibraciones queda último)
      const soA = a.sort_order ?? 0;
      const soB = b.sort_order ?? 0;
      if (soA !== soB) return soA - soB;

      // 🔹 primero ligas, luego KO, luego cualquier otro formato
      const order = (fmt?: string) => {
        if (fmt === 'league') return 0;
        if (fmt === 'knockout') return 1;
        return 2;
      };

      const diff = order(a.format) - order(b.format);
      if (diff !== 0) return diff;

      // dentro del mismo tipo, más nuevo primero (start_date descendente)
      return (b.start_date || '').localeCompare(a.start_date || '');
    });

  const historicTournaments = [...tournaments]
    .filter(t => t.status === 'closed' || t.status === 'completed' || t.status === 'finished')
    .sort((a, b) => (b.start_date || '').localeCompare(a.start_date || ''));

  const menHistoricTournaments = historicTournaments.filter(t =>
    /^PPC Edición/i.test((t.name || '').trim())
  );

  const womenHistoricTournaments = historicTournaments.filter(t =>
    /^WPPC Edición/i.test((t.name || '').trim())
  );

  const calibrationHistoricTournaments = historicTournaments.filter(t =>
    /^Calibraciones/i.test((t.name || '').trim())
  );

  const otherHistoricTournaments = historicTournaments.filter(t => {
    const name = (t.name || '').trim();

    const isMen = /^PPC Edición/i.test(name);
    const isWomen = /^WPPC Edición/i.test(name);
    const isCalibration = /^Calibraciones/i.test(name);

    return !isMen && !isWomen && !isCalibration;
  });

  const activeHistoricTournaments =
    historicTab === 'men'
      ? menHistoricTournaments
      : historicTab === 'women'
      ? womenHistoricTournaments
      : historicTab === 'calibrations'
      ? calibrationHistoricTournaments
      : otherHistoricTournaments;

  const handleEditAvatarSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const target = e.target;
    if (!target || !target.files) return;

    const file = target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      if (event.target?.result) {
        try {
          setLoading(true);
          const originalDataUrl = event.target.result as string;
          
          // Redimensionamos la imagen también aquí
          const resizedDataUrl = await resizeImage(originalDataUrl, 400);
          
          // Guardamos el archivo redimensionado para subirlo (necesitamos convertirlo de nuevo)
          setPendingAvatarFile(dataURLtoFile(resizedDataUrl, 'avatar.jpg'));
          
          // Actualizamos la vista previa en el modal
          setEditUser(prev => ({ ...prev, profilePic: resizedDataUrl }));

        } catch (err) {
          console.error("Error resizing image:", err);
          alert("Hubo un error al procesar la imagen.");
        } finally {
          setLoading(false);
        }
      }
    };
    reader.readAsDataURL(file);
  };


  const saveProfileChanges = async () => {
    if (editUser.name) {
      try {
        setLoading(true);
        
        // Update profile name
        const { error: profileError } = await supabase
          .from('profiles')
          .update({ name: editUser.name })
          .eq('id', currentUser?.id);
          
        if (profileError) throw profileError;
        
        // Refresh data
        loadInitialData(session?.user.id);
        
        track('act_profile_save');
        setEditProfile(false);
      } catch (err: any) {
        setError(err.message);
        alert(`Error saving profile: ${err.message}`);
        console.error('Profile update error:', err);
      } finally {
        setLoading(false);
      }
    }
  };

  const isAdmin = currentUser?.role === 'admin';

  if (loading) {
    return (
      // Contenedor principal que centra todo en la pantalla
      <div className="min-h-screen bg-gradient-to-br from-emerald-700 via-emerald-800 to-emerald-900 flex items-center justify-center p-4">
        
        {/* Contenedor interno:
          - Se quita el fondo blanco ('bg-white') y la sombra para hacerlo transparente.
          - Se añade 'flex flex-col items-center' para centrar la imagen y el texto.
        */}
        <div className="w-full max-w-md text-center flex flex-col items-center">
          
          <img
            src="/loading-beer.gif" // Asegúrate que este sea el nombre de tu GIF en la carpeta 'public'
            alt="Cargando..."
            // Se aumenta el tamaño de la imagen. Puedes cambiar 'h-40 w-40' al tamaño que prefieras.
            className="h-40 w-40" 
          />
          
          {/* Se cambia el color del texto a blanco para que se vea sobre el fondo verde */}
          <p className="mt-4 text-white font-semibold text-lg">
            Cargando tu pinta...
          </p>

        </div>
      </div>
    );
  }

  // Error state
  if (error) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-emerald-700 via-emerald-800 to-emerald-900 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-2xl p-8 w-full max-w-md">
          <h2 className="text-2xl font-bold text-red-600 mb-4">Error</h2>
          <p className="text-gray-600 mb-6">{error}</p>
          <button 
            onClick={() => { setError(null); if (session?.user) loadInitialData(session.user.id); }}
            className="bg-emerald-600 text-white px-4 py-2 rounded-lg hover:bg-emerald-700 transition duration-200"
          >
            Try Again
          </button>
        </div>
      </div>
    );
  }

  // Monitor accessible without login
  if (showMonitor) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-emerald-700 via-emerald-800 to-emerald-900">
        <header className="bg-white shadow-lg sticky top-0 z-10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                {currentUser && (
                  <button
                    type="button"
                    onClick={() => setShowNavMenu(v => !v)}
                    className="p-3 sm:p-2 rounded-full hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0"
                    aria-label="Abrir menú"
                  >
                    <svg className="w-7 h-7 sm:w-6 sm:h-6 text-gray-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16"/>
                    </svg>
                  </button>
                )}
                <img src="/ppc-logo.png" alt="PPC Logo" className="w-auto h-10 sm:h-12 md:h-14 lg:h-16 object-contain" />
                <div className="ml-2">
                  <button
                    type="button"
                    onClick={() => { setShowMonitor(false); setShowMonitorTips(false); }}
                    className="text-emerald-700 hover:text-emerald-900 font-semibold text-sm mb-0.5 flex items-center gap-1"
                  >
                    ← Volver
                  </button>
                  <div className="flex items-center gap-2">
                    <h1 className="text-2xl sm:text-3xl font-bold text-gray-800">Buscador Cancha 2.0</h1>
                    <span className="text-xs bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full font-bold uppercase tracking-wider">Beta</span>
                  </div>
                </div>
              </div>
              {/* Tips toggle button */}
              <button
                type="button"
                onClick={() => setShowMonitorTips(v => !v)}
                className={`text-sm font-semibold px-4 py-2 rounded-lg transition ${
                  showMonitorTips
                    ? 'bg-emerald-600 text-white'
                    : 'bg-gray-100 text-gray-700 hover:bg-emerald-50 hover:text-emerald-700'
                }`}
              >
                {showMonitorTips ? '← Canchas' : 'Tips'}
              </button>
            </div>
          </div>
        </header>
        {renderNavMenu()}
        {showMonitorTips ? (
          <FindTennisCourt onBack={() => setShowMonitorTips(false)} />
        ) : (
          <div className="p-4 sm:p-6">
            <CourtFinder onBack={() => setShowMonitor(false)} currentUserId={currentUser?.id ?? null} isAdmin={currentUser?.role === 'admin'} profiles={profiles} />
          </div>
        )}
      </div>
    );
  }

  // 📺 OBS Overlay — público, sin auth (necesario para PRISM/OBS)
  if (overlayMatchId) {
    return <LiveOverlay matchId={overlayMatchId} theme={overlayTheme} />;
  }

  if (loginView) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-emerald-700 via-emerald-800 to-emerald-900 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-2xl p-8 w-full max-w-md">
          <div className="text-center mb-8">
            <h1 className="text-4xl font-bold text-gray-800 mb-2">Pinta Post Championship</h1>
            <p className="text-gray-600">Tennis League</p>
            {/* LOGO PPC: centrado, tamaño responsive */}
            <img
              src="/ppc-logo.png"
              alt="PPC Logo"
              className="mx-auto mt-4 h-24 w-auto md:h-32"
            />
          </div>

          {registrationStep === 1 ? (
            <>
              {/* Google OAuth — works for both login and signup */}
              <button
                type="button"
                onClick={handleGoogleLogin}
                className="w-full flex items-center justify-center gap-3 px-4 py-3 border border-gray-300 rounded-lg hover:bg-gray-50 transition duration-200 mb-5"
              >
                <svg className="w-5 h-5" viewBox="0 0 24 24"><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/><path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/><path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/><path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/></svg>
                <span className="text-sm font-medium text-gray-700">Continuar con Google</span>
              </button>

              {/* Divider */}
              <div className="relative mb-5">
                <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-gray-200" /></div>
                <div className="relative flex justify-center text-xs"><span className="bg-white px-3 text-gray-500">o con email</span></div>
              </div>

              {/* Tabs */}
              <div className="flex mb-6 bg-gray-100 rounded-lg p-1">
                <button
                  type="button"
                  onClick={() => setAuthTab('login')}
                  className={`flex-1 py-2.5 text-sm font-semibold rounded-md transition ${
                    authTab === 'login'
                      ? 'bg-white text-gray-800 shadow-sm'
                      : 'text-gray-500 hover:text-gray-700'
                  }`}
                >
                  Iniciar Sesión
                </button>
                <button
                  type="button"
                  onClick={() => setAuthTab('register')}
                  className={`flex-1 py-2.5 text-sm font-semibold rounded-md transition ${
                    authTab === 'register'
                      ? 'bg-white text-gray-800 shadow-sm'
                      : 'text-gray-500 hover:text-gray-700'
                  }`}
                >
                  Crear Cuenta
                </button>
              </div>

              {/* Login form */}
              {authTab === 'login' && (
                <form onSubmit={handleLogin}>
                  <div className="space-y-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                      <input
                        type="email"
                        value={newUser.email}
                        onChange={(e) => setNewUser({...newUser, email: e.target.value})}
                        className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Contraseña</label>
                      <input
                        type="password"
                        value={newUser.password}
                        onChange={(e) => setNewUser({...newUser, password: e.target.value})}
                        className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                        required
                      />
                    </div>
                    <button
                      type="submit"
                      className="w-full bg-emerald-600 text-white py-3 rounded-lg font-semibold hover:bg-emerald-700 transition duration-200"
                    >
                      Entrar
                    </button>
                    <div className="text-center">
                      <button
                        type="button"
                        onClick={handlePasswordReset}
                        className="text-sm text-gray-500 hover:text-gray-700 hover:underline focus:outline-none"
                      >
                        ¿Olvidaste tu contraseña?
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {/* Entrar como invitado (solo lectura) */}
              {authTab === 'login' && (
                <div className="mt-5 pt-5 border-t border-gray-200">
                  <button
                    type="button"
                    onClick={handleGuestLogin}
                    disabled={guestLoading}
                    className="w-full bg-gray-100 text-gray-700 py-3 rounded-lg font-semibold hover:bg-gray-200 transition duration-200 disabled:opacity-60"
                  >
                    {guestLoading ? 'Entrando…' : 'Entrar como invitado'}
                  </button>
                  <p className="text-center text-xs text-gray-500 mt-2">
                    Explora la web en modo solo lectura, sin necesidad de cuenta.
                  </p>
                </div>
              )}

              {/* Register form (step 1: name + email) */}
              {authTab === 'register' && (
                <form onSubmit={handleRegister}>
                  <div className="space-y-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Nombre Completo</label>
                      <input
                        type="text"
                        value={newUser.name}
                        onChange={(e) => setNewUser({...newUser, name: e.target.value})}
                        className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                      <input
                        type="email"
                        value={newUser.email}
                        onChange={(e) => setNewUser({...newUser, email: e.target.value})}
                        className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                        required
                      />
                    </div>
                    <button
                      type="submit"
                      className="w-full bg-emerald-600 text-white py-3 rounded-lg font-semibold hover:bg-emerald-700 transition duration-200"
                    >
                      Continuar
                    </button>
                    <p className="text-xs text-gray-500 text-center">Utiliza Nombre + Apellido, y correo personal</p>
                  </div>
                </form>
              )}
            </>
          ) : registrationStep === 2 ? (
            <div>
              <h2 className="text-2xl font-semibold text-gray-800 mb-6">Completar Perfil</h2>
              <form onSubmit={handleRegister}>
                <div className="space-y-6">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">Foto de Perfil</label>
                    <div className="border-2 border-dashed border-gray-300 rounded-lg p-6 text-center">
                      {(pendingAvatarPreview || editUser.profilePic) ? (
                        <img
                          src={pendingAvatarPreview || editUser.profilePic}
                          alt="Profile preview"
                          className="mx-auto h-24 w-24 rounded-full object-cover"
                        />
                      ) : (
                        <svg className="mx-auto h-12 w-12 text-gray-500" stroke="currentColor" fill="none" viewBox="0 0 48 48">
                          <path d="M28 8H12a4 4 0 00-4 4v20m32-12v8m0 0v8a4 4 0 01-4 4H12a4 4 0 01-4-4v-4m32-4l-3.172-3.172a4 4 0 00-5.656 0L28 28M8 32l9.172-9.172a4 4 0 015.656 0L28 28m0 0l4 4m4-24h8m-4 4v8m-12 4h.02" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                        </svg>
                      )}

                      <div className="mt-4">
                        <label className="cursor-pointer bg-emerald-600 text-white px-4 py-2 rounded-lg hover:bg-emerald-700 transition duration-200">
                          Subir Foto
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={handleProfilePicUpload}
                          />
                        </label>
                      </div>
                      <p className="mt-2 text-sm text-gray-500">PNG/JPG hasta 10MB</p>
                    </div>

                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">Preferred Locations</label>
                    <div className="grid grid-cols-2 gap-2">
                      {locationsList.map(location => (
                        <label key={location} className="flex items-center">
                          <input
                            type="checkbox"
                            checked={newUser.locations.includes(location)}
                            onChange={() => toggleLocation(location)}
                            className="w-4 h-4 text-emerald-600 border-gray-300 rounded focus:ring-emerald-500"
                          />
                          <span className="ml-2 text-sm text-gray-700">{location}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">Availability</label>
                    <div className="border rounded-lg overflow-hidden">
                      {/* Mobile responsive table with horizontal scrolling */}
                      <div className="overflow-x-auto">
                        <table className="w-full">
                          <thead className="bg-gray-50">
                            <tr>
                              <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Day</th>
                              {timeSlots.map(slot => (
                                <th key={slot} className="px-4 py-2 text-center text-xs font-medium text-gray-500 uppercase">{slot}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="bg-white divide-y divide-gray-200">
                            {days.map(day => (
                              <tr key={day}>
                                <td className="px-4 py-2 text-sm font-medium text-gray-900">{day}</td>
                                {timeSlots.map(slot => (
                                  <td key={slot} className="px-4 py-2 text-center">
                                    <input
                                      type="checkbox"
                                      checked={newUser.availability[day]?.includes(slot) || false}
                                      onChange={() => toggleAvailability(day, slot)}
                                      className="w-4 h-4 text-emerald-600 border-gray-300 rounded focus:ring-emerald-500"
                                    />
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                    <p className="mt-2 text-sm text-gray-500 text-center md:text-left">
                      * All time slots are visible on mobile with horizontal scrolling
                    </p>
                  </div>

                  <div className="flex space-x-4">
                    <button
                      type="button"
                      onClick={() => setRegistrationStep(1)}
                      className="flex-1 bg-gray-500 text-white py-3 rounded-lg font-semibold hover:bg-gray-600 transition duration-200"
                    >
                      Back
                    </button>
                    <button
                      type="submit"
                      className="flex-1 bg-emerald-600 text-white py-3 rounded-lg font-semibold hover:bg-emerald-700 transition duration-200"
                    >
                      Continue
                    </button>
                  </div>
                </div>
              </form>
            </div>
          ) : (
            <div>
              <h2 className="text-2xl font-semibold text-gray-800 mb-6">Unirse al Torneo</h2>
              <form onSubmit={handleRegister}>
                <div className="space-y-6">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">Seleccionar Torneo</label>
                    <select
                      value={pickedTournamentId}
                      onChange={(e) => {
                        setPickedTournamentId(e.target.value);
                        setPickedDivisionId(''); // reset división al cambiar torneo
                      }}
                      className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                      required
                    >
                      <option value="">Seleccionar Torneo</option>
                      {(tournaments || [])
                        // Solo ligas con inscripción abierta (incluye Calibraciones); las copas van aparte
                        .filter(t => isRegistrationOpen(t) && t.format !== 'knockout')
                        .map(t => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">Seleccionar División</label>
                    <select
                      value={pickedDivisionId}
                      onChange={(e) => setPickedDivisionId(e.target.value)}
                      className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                      required
                      disabled={!pickedTournamentId}
                    >
                      <option value="">Seleccionar División</option>
                      {(divisions || [])
                        .filter(d => d.tournament_id === pickedTournamentId)
                        .map(d => {
                          const count = (registrations || []).filter(r =>
                            r.division_id === d.id && r.status !== 'retired'
                          ).length;
                          const isFull = d.capacity ? count >= d.capacity : false;
                          return (
                            <option key={d.id} value={d.id} disabled={isFull}>
                              {d.name}{isFull ? ' (sin cupos)' : ''}
                            </option>
                          );
                        })}
                    </select>
                  </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">Contraseña</label>
                      <input
                        type="password"
                        value={newUser.password}
                        onChange={(e) => setNewUser({...newUser, password: e.target.value})}
                        className={`w-full px-4 py-3 border rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent ${
                          newUser.password && newUser.password.length < 6
                            ? 'border-red-400 bg-red-50'
                            : 'border-gray-300'
                        }`}
                        required
                        minLength={6}
                      />
                      {newUser.password && newUser.password.length < 6 ? (
                        <p className="text-xs text-red-500 mt-1">La contraseña debe tener al menos 6 caracteres ({newUser.password.length}/6)</p>
                      ) : (
                        <p className="text-xs text-gray-500 mt-1">Mínimo 6 caracteres</p>
                      )}
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">Confirmar Contraseña</label>
                      <input
                        type="password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className={`w-full px-4 py-3 border rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent ${
                          confirmPassword && confirmPassword !== newUser.password
                            ? 'border-red-400 bg-red-50'
                            : 'border-gray-300'
                        }`}
                        required
                        minLength={6}
                      />
                      {confirmPassword && confirmPassword !== newUser.password && (
                        <p className="text-xs text-red-500 mt-1">Las contraseñas no coinciden</p>
                      )}
                    </div>

                  {/* Casilla de verificación */}
                  <div className="flex items-start mt-4">
                      <div className="flex items-center h-5">
                      <input
                          id="commitment"
                          name="commitment"
                          type="checkbox"
                          checked={hasCommitted}
                          onChange={(e) => setHasCommitted(e.target.checked)}
                          className="focus:ring-emerald-500 h-4 w-4 text-emerald-600 border-gray-300 rounded"
                      />
                      </div>
                      <div className="ml-3 text-sm">
                      <label htmlFor="commitment" className="font-medium text-gray-700">
                          Me comprometo a jugar todos mis partidos e ir por una Pinta Post
                      </label>
                      </div>
                  </div>

                  {/* Botones de acción */}
                  <div className="flex space-x-4 mt-6">
                      <button
                          type="button"
                          onClick={() => setRegistrationStep(2)}
                          className="flex-1 bg-gray-500 text-white py-3 rounded-lg font-semibold hover:bg-gray-600 transition duration-200"
                      >
                          Volver
                      </button>
                      
                      {hasCommitted && (
                      <button
                          type="submit"
                          className="flex-1 bg-emerald-600 text-white py-3 rounded-lg font-semibold hover:bg-emerald-700 transition duration-200"
                      >
                          Completar Registro
                      </button>
                      )}
                  </div>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (editProfile) {
    return (
      <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 pt-8 overflow-y-auto">
        <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl p-6 max-h-[90vh] overflow-y-auto">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-2xl font-semibold text-gray-800">Edit Profile</h2>
            <button onClick={() => setEditProfile(false)} className="text-gray-500 hover:text-gray-700" aria-label="Close">✕</button>
          </div>
          <form onSubmit={handleSaveProfile} className="space-y-6">
            {/* Avatar */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Profile Picture</label>
              <div className="border-2 border-dashed border-gray-300 rounded-lg p-6 text-center">
                {editUser.profilePic ? (
                  <img
                    src={editUser.profilePic}
                    alt="Preview"
                    className="mx-auto h-24 w-24 rounded-full object-cover"
                  />
                ) : (
                  <p className="text-sm text-gray-500">No image selected</p>
                )}
                <div className="mt-4">
                  <label className="cursor-pointer bg-emerald-600 text-white px-4 py-2 rounded-lg hover:bg-emerald-700 transition">
                    Upload Photo
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleEditAvatarSelect}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
            </div>

            {/* Nombre */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Full Name</label>
              <input
                type="text"
                value={editUser.name}
                onChange={(e) => setEditUser(prev => ({ ...prev, name: e.target.value }))}
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                required
              />

              <label className="block text-sm font-medium text-gray-700 mt-4">Preferred name (nickname)</label>
              <input
                value={editUser.nickname}
                onChange={e => setEditUser(v => ({ ...v, nickname: e.target.value }))}
                className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-green-500 focus:ring-emerald-500"
                placeholder="Ej: Pato, Nico, Koke..."
              />
            </div>

            {/* Email */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Email</label>
              <input
                type="email"
                value={editUser.email ?? ''}
                onChange={(e) => setEditUser(prev => ({ ...prev, email: e.target.value }))}
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                required
              />
            </div>

            {/* Postcode */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Postcode</label>
              <input
                type="text"
                value={editUser.postal_code || ''}
                onChange={(e) => {
                  const v = e.target.value.toUpperCase().trim();
                  setEditUser(prev => ({ ...prev, postal_code: v }));
                }}
                placeholder="SW1A 1AA"
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
              />
              <p className="mt-1 text-xs text-gray-500">Opcional. Ayuda a encontrar canchas cerca tuyo.</p>
            </div>

            {/* Password (opcional) */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">New Password (optional)</label>
              <input
                type="password"
                value={editUser.password}
                onChange={(e) => setEditUser(prev => ({ ...prev, password: e.target.value }))}
                placeholder="Deja en blanco para mantener la actual"
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
              />
            </div>

            {/* Preferred Locations */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Preferred Locations</label>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                {locationsList.map(location => (
                  <label key={location} className="flex items-center">
                    <input
                      type="checkbox"
                      checked={editUser.locations.includes(location)}
                      onChange={() => handleEditToggleLocation(location)}
                      className="w-4 h-4 text-emerald-600 border-gray-300 rounded focus:ring-emerald-500"
                    />
                    <span className="ml-2 text-sm text-gray-700">{location}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Availability */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Availability</label>
              <div className="border rounded-lg overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Day</th>
                      {timeSlots.map(slot => (
                        <th
                          key={slot}
                          className="px-4 py-2 text-center text-xs font-medium text-gray-500 uppercase"
                        >
                          {slot.split(' ')[0]}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {days.map(day => (
                      <tr key={day}>
                        <td className="px-4 py-3 text-sm font-medium text-gray-900">{day}</td>
                        {timeSlots.map(slot => (
                          <td key={slot} className="px-4 py-3 text-center">
                            <input
                              type="checkbox"
                              checked={editUser.availability[day]?.includes(slot) || false}
                              onChange={() => handleEditToggleAvailability(day, slot)}
                              className="w-4 h-4 text-emerald-600 border-gray-300 rounded focus:ring-emerald-500"
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {profileError && (
              <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-700">
                {profileError}
              </div>
            )}

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setEditProfile(false)}
                className="flex-1 bg-gray-200 text-gray-800 py-3 rounded-lg font-semibold hover:bg-gray-300 transition"
                disabled={savingProfile}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 bg-emerald-600 text-white py-3 rounded-lg font-semibold hover:bg-emerald-700 transition disabled:opacity-60"
                disabled={savingProfile}
              >
                {savingProfile ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>

        </div>
      </div>
    );
  }

  if (editingSchedule) {
    return (
      <div className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-50 p-4">
        <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl p-6">
          <h3 className="text-2xl font-bold text-gray-800 mb-6">Editar partido programado</h3>

          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Fecha</label>
              <input
                type="date"
                lang="es-CL"
                value={editedSchedule.date}
                onChange={(e) => setEditedSchedule(s => ({ ...s, date: e.target.value }))}
                className="w-full px-3 py-2 border border-gray-300 rounded"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Hora</label>
              <select
                value={editedSchedule.time}
                onChange={(e) => setEditedSchedule(s => ({ ...s, time: e.target.value }))}
                className="w-full px-3 py-2 border border-gray-300 rounded"
              >
                <option value="">Selecciona hora</option>
                {timeOptions.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Location (zona)</label>
              <select
                value={editedSchedule.locationName}
                onChange={(e) => setEditedSchedule(s => ({ ...s, locationName: e.target.value }))}
                className="w-full px-3 py-2 border border-gray-300 rounded"
              >
                <option value="">(sin zona)</option>
                {locations.map(l => <option key={l.id} value={l.name}>{l.name}</option>)}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Lugar específico</label>
              <input
                type="text"
                placeholder="Ej: Clapham Common Court 4"
                value={editedSchedule.location_details}
                onChange={(e) => setEditedSchedule(s => ({ ...s, location_details: e.target.value }))}
                className="w-full px-3 py-2 border border-gray-300 rounded"
              />
            </div>
          </div>
          {/* Acciones */}
          <div className="flex items-center justify-between mt-8">
            {/* Izquierda: borrar */}
            <button
              onClick={() => handleDeleteScheduledMatch()} 
              className="px-5 py-2 rounded bg-red-600 text-white hover:bg-red-700"
            >
              Borrar partido
            </button>

            {/* Derecha: cancelar / guardar */}
            <div className="flex gap-3">
              <button
                onClick={() => setEditingSchedule(null)}
                className="px-5 py-2 rounded bg-gray-200 hover:bg-gray-300"
              >
                Cancelar
              </button>
              <button
                onClick={handleSaveEditedSchedule}
                className="px-5 py-2 rounded bg-emerald-600 text-white hover:bg-emerald-700"
              >
                Guardar cambios
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }


  if (editingMatch) {
    // Nombres para etiquetar inputs
    const p1Name = profiles.find(p => p.id === editingMatch.home_player_id)?.name || 'Player 1';
    const p2Name = profiles.find(p => p.id === editingMatch.away_player_id)?.name || 'Player 2';

    return (
      <div className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-50 p-4">
        <div className="bg-white w-full max-w-[92vw] sm:max-w-xl md:max-w-2xl rounded-2xl shadow-2xl ring-1 ring-black/5 p-4 sm:p-6 max-h-[80vh] overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]">
          <h3 className="text-2xl sm:text-3xl font-semibold tracking-tight text-gray-900 mb-4 sm:mb-6">Edit Match Result</h3>

          {/* Sets con nombres + agregar/quitar */}
          <div className="border border-gray-200 rounded-xl p-4 sm:p-5 space-y-4 bg-white/60">
            {editedMatchData.sets.map((set, index) => (
              <div key={index} className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-medium text-gray-700">Set {index + 1}</span>
                  {editedMatchData.sets.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeEditedSet(index)}
                      className="h-9 px-3 text-xs rounded-md border border-red-200 text-red-600 bg-red-50 hover:bg-red-100"
                    >
                      Remove
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                  <div>
                    <div className="text-xs text-gray-500 mb-1">{p1Name}</div>
                    <input
                      type="number"
                      value={set.score1}
                      onChange={(e) => updateEditedSetScore(index, 'score1', e.target.value)}
                      className="w-full h-11 text-base px-3 border border-gray-300 rounded-lg text-center focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                    />
                  </div>
                  <div>
                    <div className="text-xs text-gray-500 mb-1">{p2Name}</div>
                    <input
                      type="number"
                      value={set.score2}
                      onChange={(e) => updateEditedSetScore(index, 'score2', e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 rounded text-center"
                    />
                  </div>
                </div>
              </div>
            ))}

            <div className="pt-2">
              <button
                type="button"
                onClick={addEditedSet}
                className="text-sm h-11 px-4 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50"
              >
                + Agregar set
              </button>
            </div>
          </div>

          {/* Pintas */}
          <div className="mt-6 space-y-3">
            <div className="flex items-center">
              <input
                id="editHadPint"
                type="checkbox"
                checked={editedMatchData.hadPint}
                onChange={(e) => setEditedMatchData({ ...editedMatchData, hadPint: e.target.checked })}
                className="size-5 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
              />
              <label htmlFor="editHadPint" className="ml-2 text-sm text-gray-700">
                ¿Se tomaron una Pinta post?
              </label>
            </div>

            {editedMatchData.hadPint && (
              <div className="ml-6">
                <label className="text-sm font-medium text-gray-700">¿Cuántas cada uno?</label>
                <input
                  type="number"
                  min="1"
                  value={editedMatchData.pintsCount}
                  onChange={(e) =>
                    setEditedMatchData({ ...editedMatchData, pintsCount: e.target.value})
                  }
                  className="w-24 h-11 text-base px-3 border border-gray-300 rounded-lg text-center ml-2 focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                />
              </div>
            )}
          </div>

          {/* Anécdota del partido */}
          <label className="block text-sm font-medium text-gray-700 mt-4">
            Anécdota (opcional, máx. 50 palabras)
          </label>
          <textarea
            value={editedMatchData.anecdote ?? ''}
            onChange={(e) => {
              let text = e.target.value ?? '';

              // Separar por espacios, contar palabras, pero sin eliminar los espacios del texto
              const words = text.trim().split(/\s+/);
              if (words.length > 50) {
                // Cortar al número 50, pero manteniendo el resto del texto con espacios normales
                text = words.slice(0, 50).join(' ');
              }

              setEditedMatchData(prev => ({ ...prev, anecdote: text }));
            }}
            rows={3}
            placeholder="Ej: se definió en tiebreak del 2° set..."
            className="mt-1 block w-full min-h-[96px] text-base rounded-lg border border-gray-300 focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
          />
          <p className="text-xs text-gray-500 mt-1">
            {((editedMatchData.anecdote || '').trim().split(/\s+/).filter(Boolean).length)} / 50 palabras
          </p>

          {/* Acciones */}
          <div className="mt-6 sm:mt-8 flex flex-col-reverse sm:flex-row sm:items-center gap-3 sm:gap-4">
            {/* Izquierda: borrar partido */}
            <button
              onClick={handleDeleteMatch}
              className="w-full sm:w-auto inline-flex justify-center items-center h-11 px-5 rounded-lg bg-red-600 text-white font-medium hover:bg-red-700"
            >
              Borrar partido
            </button>

            {/* Derecha: cancelar / guardar */}
            <div className="flex gap-3">
              <button
                onClick={() => setEditingMatch(null)}
                className="w-full sm:w-auto inline-flex justify-center items-center h-11 px-5 rounded-lg bg-gray-100 text-gray-800 font-medium hover:bg-gray-200"
              >
                Cancelar
              </button>
              <button
                onClick={handleSaveEditedMatch}
                className="w-full sm:ml-auto sm:w-auto inline-flex justify-center items-center h-11 px-5 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700"
              >
                Guardar cambios
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (showBookingPanel && (isBookingAdmin || visibleBookingAccounts.length > 0)) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-emerald-700 via-emerald-800 to-emerald-900">
        <header className="bg-white shadow-lg sticky top-0 z-10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowNavMenu(v => !v)}
                  className="p-3 sm:p-2 rounded-full hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0"
                  aria-label="Abrir menú"
                  title="Menú"
                >
                  <svg className="w-7 h-7 sm:w-6 sm:h-6 text-gray-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16"/>
                  </svg>
                </button>
                <img
                  src="/ppc-logo.png"
                  alt="PPC Logo"
                  className="w-auto h-10 sm:h-12 md:h-14 lg:h-16 object-contain"
                />
                <div className="ml-2">
                  <button
                    onClick={() => {
                      setShowBookingPanel(false);
                      setSelectedTournament(null);
                      setSelectedDivision(null);
                      setSelectedPlayer(null);
                    }}
                    className="text-emerald-700 hover:text-emerald-900 font-semibold text-sm mb-0.5 flex items-center gap-1"
                  >
                    ← Volver a torneos
                  </button>
                  <h1 className="text-2xl sm:text-3xl font-bold text-gray-800">Reservas automáticas</h1>
                </div>
              </div>
                      
              {currentUser && (
                <div className="flex items-center gap-2 md:gap-4">
                  <button
                    type="button"
                    onClick={goToMyPlayerProfile}
                    className="min-w-0 max-w-[58vw] md:max-w-none text-right hover:opacity-80 transition hidden sm:block"
                  >
                    <p className="truncate font-semibold text-gray-800">
                      {uiName(currentUser.name)}
                    </p>
                    <p className="truncate text-sm text-gray-600">
                      {currentUserLatestTournamentName}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={goToMyPlayerProfile}
                    className="rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 shrink-0"
                    aria-label="Ir a mi perfil de jugador"
                    title="Ir a mi perfil de jugador"
                  >
                    <img
                      src={avatarSrc(currentUser)}
                      onError={(e) => { (e.currentTarget as HTMLImageElement).src = '/default-avatar.png'; }}
                      alt="Profile"
                      className="h-10 w-10 rounded-full object-cover ring-1 ring-gray-200 hover:opacity-90 transition"
                    />
                  </button>
                </div>
              )}

            </div>
          </div>
        </header>
        {renderNavMenu()}

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <section className="bg-white/90 rounded-2xl shadow-lg p-6 border border-green-100">
            {/* Tabs */}
            <div className="flex gap-1 mb-6 border-b border-gray-200">
              <button
                onClick={() => setBookingPanelTab('crear')}
                className={`px-4 py-2.5 text-sm font-medium rounded-t-lg transition ${
                  bookingPanelTab === 'crear'
                    ? 'bg-emerald-100 text-emerald-800 border-b-2 border-emerald-600'
                    : 'text-gray-600 hover:text-gray-800 hover:bg-gray-50'
                }`}
              >
                ➕ Crear reserva
              </button>
              <button
                onClick={() => setBookingPanelTab('reservas')}
                className={`px-4 py-2.5 text-sm font-medium rounded-t-lg transition ${
                  bookingPanelTab === 'reservas'
                    ? 'bg-emerald-100 text-emerald-800 border-b-2 border-emerald-600'
                    : 'text-gray-600 hover:text-gray-800 hover:bg-gray-50'
                }`}
              >
                📋 Próximas reservas
              </button>
              <button
                onClick={() => setBookingPanelTab('stats')}
                className={`px-4 py-2.5 text-sm font-medium rounded-t-lg transition ${
                  bookingPanelTab === 'stats'
                    ? 'bg-emerald-100 text-emerald-800 border-b-2 border-emerald-600'
                    : 'text-gray-600 hover:text-gray-800 hover:bg-gray-50'
                }`}
              >
                📊 Disponibilidad
              </button>
            </div>

            {/* TAB: Mis reservas */}
            {bookingPanelTab === 'reservas' && (
              <div>
                <div className="flex items-start justify-between mb-4">
                  <div>
                    <h2 className="text-xl font-bold text-gray-800">Próximas reservas en Better</h2>
                    <p className="mt-1 text-sm text-gray-500">Reservas confirmadas. Se sincroniza 2 veces al día.</p>
                  </div>
                </div>

                {/* Filter buttons */}
                <div className="flex gap-2 mb-4 flex-wrap">
                  <button
                    onClick={() => setReservasFilter('mine')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-full transition ${
                      reservasFilter === 'mine'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                    }`}
                  >
                    Mis reservas
                  </button>
                  <button
                    onClick={() => setReservasFilter('all')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-full transition ${
                      reservasFilter === 'all'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                    }`}
                  >
                    Todos
                  </button>
                  {bookingAccounts.filter(a => a.owner_profile_id !== currentUser?.id).map(acc => (
                    <button
                      key={acc.id}
                      onClick={() => setReservasFilter(acc.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-full transition ${
                        reservasFilter === acc.id
                          ? 'bg-emerald-600 text-white'
                          : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                      }`}
                    >
                      {acc.label?.split(' ')[0] || '?'}
                    </button>
                  ))}
                </div>

                {(() => {
                  // Filter bookings based on selected filter.
                  // "mine" = cuentas que el usuario gestiona (propias + compartidas,
                  // ej. Vicho con la cuenta de Dominga), no solo donde es owner.
                  const myOwnAccountIds = new Set(
                    visibleBookingAccounts
                      .filter(a => isBookingAdmin ? a.owner_profile_id === currentUser?.id : true)
                      .map(a => a.id)
                  );
                  const filteredBookings = reservasFilter === 'all'
                    ? betterBookings
                    : reservasFilter === 'mine'
                      ? betterBookings.filter(b => myOwnAccountIds.has(b.booking_account_id))
                      : betterBookings.filter(b => b.booking_account_id === reservasFilter);

                  if (filteredBookings.length === 0) {
                    return <p className="text-sm text-gray-600 py-8 text-center">No hay reservas próximas.</p>;
                  }

                  // Sort all bookings by date then player then time
                  const sorted = [...filteredBookings].sort((a, b) => {
                    const dateComp = a.starts_at.localeCompare(b.starts_at.slice(0, 10));
                    if (a.starts_at.slice(0, 10) !== b.starts_at.slice(0, 10)) return a.starts_at.localeCompare(b.starts_at);
                    const accA = bookingAccounts.find(x => x.id === a.booking_account_id)?.label || '';
                    const accB = bookingAccounts.find(x => x.id === b.booking_account_id)?.label || '';
                    if (accA !== accB) return accA.localeCompare(accB);
                    return a.starts_at.localeCompare(b.starts_at);
                  });

                  const grouped: Record<string, typeof filteredBookings> = {};
                  for (const b of sorted) {
                    const dateKey = new Date(b.starts_at).toLocaleDateString('es-CL', {
                      weekday: 'long',
                      day: 'numeric',
                      month: 'long',
                      timeZone: 'Europe/London',
                    });
                    if (!grouped[dateKey]) grouped[dateKey] = [];
                    grouped[dateKey].push(b);
                  }

                  return (
                    <div className="space-y-3">
                      {Object.entries(grouped).map(([dateLabel, bookings]) => (
                        <div key={dateLabel} className="border border-gray-200 rounded-xl overflow-hidden">
                          <div className="bg-green-50 px-4 py-2 border-b border-gray-200">
                            <h3 className="font-semibold text-gray-800 capitalize text-sm">{dateLabel}</h3>
                          </div>
                          <div className="divide-y divide-gray-100">
                            {bookings.map((b) => {
                              const startLocal = new Date(b.starts_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' });
                              const courtShort = b.court_name
                                .replace('Highbury Fields Tennis ', '')
                                .replace('Highbury Fields ', '');
                              const account = bookingAccounts.find(a => a.id === b.booking_account_id);
                              const playerName = account?.label || '—';
                              const canCancelThis = b.can_cancel && canManageBookingAccount(b.booking_account_id);
                              return (
                                <div key={b.id} className="px-4 py-2 flex items-center justify-between gap-2 hover:bg-gray-50">
                                  <div className="flex items-center gap-3">
                                    <div className="text-sm font-bold text-gray-800 w-[50px]">
                                      {startLocal}
                                    </div>
                                    <div className="font-medium text-gray-800 text-sm">{courtShort}</div>
                                    <div className="text-xs text-gray-500">{playerName}</div>
                                  </div>
                                  {canCancelThis && (
                                    <button
                                      onClick={() => handleCancelBetterBooking({ id: b.id, better_booking_id: b.better_booking_id, booking_account_id: b.booking_account_id })}
                                      disabled={cancellingBookingId === b.id}
                                      className="text-xs text-red-600 border border-red-200 px-2 py-1 rounded-md hover:bg-red-50 transition-colors disabled:opacity-50 shrink-0"
                                    >
                                      {cancellingBookingId === b.id ? '...' : '✕ Cancelar'}
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>
            )}

            {/* TAB: Crear reserva (existing content) */}
            {bookingPanelTab === 'crear' && (
            <div>
            <div className="flex items-start justify-between mb-6">
              <div>
                <h2 className="text-2xl font-bold text-gray-800">
                  Reservas automáticas Better
                </h2>
                <p className="mt-1 text-sm text-gray-600">
                  Programa que el bot reserve automáticamente una cancha en Highbury o Rosemary,
                  usando el crédito de tu cuenta Better. <strong className="font-bold text-gray-900">Se recomienda hacerlo 7 días antes.  </strong>
                </p>
                <p className="mt-1 text-xs text-gray-500">
                  Por ahora solo soporta Highbury Fields y Rosemary Gardens (Islington Tennis Centre) y
                  reservas de hasta 2 horas.
                </p>
              </div>
              <div className="hidden sm:flex items-center justify-center w-16 h-16 rounded-full bg-green-100 text-green-700 text-2xl">
                🎾
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* FORMULARIO IZQUIERDA */}
              <div className="border border-gray-200 rounded-xl p-4">
                <h3 className="font-semibold text-gray-800 mb-3">
                  Crear nueva reserva
                </h3>

                {bookingError && (
                  <div className="mb-3 text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">
                    {bookingError}
                  </div>
                )}

                <form onSubmit={handleCreateBooking} className="space-y-4">
                  {/* Cuenta Better */}
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Cuenta Better
                    </label>
                    <select
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                      value={newBooking.better_account_id || ''}  // UI en string
                      onChange={(e) => {
                        bookingAccountChosenManually.current = true;
                        setNewBooking({ ...newBooking, better_account_id: e.target.value });
                      }}
                      required
                    >
                      <option value="">Selecciona una cuenta</option>
                      {visibleBookingAccounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.label?.trim?.()
                            || acc.env_username_key?.trim?.()
                            || `Cuenta ${acc.id.slice(0,8)}…`}
                        </option>
                      ))}
                    </select>

                    {/* Mostrar créditos de la cuenta seleccionada */}
                    {(() => {
                      if (!newBooking.better_account_id) return null;
                      const selectedAcc = visibleBookingAccounts.find(a => a.id === newBooking.better_account_id);
                      const label = selectedAcc?.label?.trim() || selectedAcc?.env_username_key?.trim() || '';
                      const creditInfo = accountCredits[label];
                      if (!creditInfo) return (
                        <p className="mt-1.5 text-xs text-gray-500">Sin datos de créditos aún</p>
                      );
                      // Precio según venue seleccionado (en peniques).
                      // Indoor/Outdoor tienen precio fijo de socio (no están en la tabla de créditos).
                      const _slug = newBooking.activity_slug;
                      let costPence: number;
                      if (_slug === BOOKING_VENUES.indoor.activity_slug) {
                        costPence = 3550; // £35.50 socio indoor
                      } else if (_slug === BOOKING_VENUES.outdoor.activity_slug) {
                        costPence = 1275; // £12.75 socio outdoor
                      } else if (_slug === BOOKING_VENUES.rosemary.activity_slug) {
                        costPence = creditInfo.costRosemary ?? 1285;
                      } else {
                        costPence = creditInfo.costHighbury ?? 1285;
                      }
                      const hasEnough = creditInfo.credits >= costPence;
                      const numReservas = costPence > 0 ? Math.floor(creditInfo.credits / costPence) : 0;
                      const updatedAgo = (() => {
                        const diff = Date.now() - new Date(creditInfo.updatedAt).getTime();
                        const mins = Math.floor(diff / 60000);
                        if (mins < 60) return `hace ${mins} min`;
                        const hrs = Math.floor(mins / 60);
                        if (hrs < 24) return `hace ${hrs}h`;
                        return `hace ${Math.floor(hrs / 24)}d`;
                      })();
                      return (
                        <div className={`mt-1.5 px-3 py-2 rounded-lg text-sm ${hasEnough ? 'bg-green-50 text-green-800' : 'bg-amber-50 text-amber-800'}`}>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-medium">💳 £{(creditInfo.credits / 100).toFixed(2)}</span>
                            <span className="text-xs opacity-70">({updatedAgo})</span>
                          </div>
                          <div className="mt-0.5 text-xs">
                            {hasEnough ? (
                              <span>✅ Alcanza para {numReservas} reserva{numReservas > 1 ? 's' : ''} (£{(costPence / 100).toFixed(2)} c/u)</span>
                            ) : (
                              <span className="font-medium">⚠️ No alcanza — necesitas £{(costPence / 100).toFixed(2)} por reserva</span>
                            )}
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  {/* Sede / Venue / Actividad */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Sede
                      </label>
                      <select
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                        value={selectedBookingVenue.key}
                        onChange={(e) => handleBookingVenueChange(e.target.value as BookingVenueKey)}
                      >
                        <option value="highbury">Highbury Fields</option>
                        <option value="indoor">Islington Indoor</option>
                        <option value="outdoor">Islington Outdoor</option>
                        <option value="rosemary">Rosemary Gardens</option>
                        {(currentUser?.id === 'cd5a32f3-a98f-4936-9b43-4f8374fa488c' || isBookingAdmin) && (
                          <option value="swimming">Open Water Swimming</option>
                        )}
                      </select>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Lugar / Venue
                      </label>
                      <input
                        type="text"
                        value={selectedBookingVenue.venue_label}
                        disabled
                        className="w-full px-3 py-2 border border-gray-200 rounded-lg bg-gray-50 text-gray-700"
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Actividad
                      </label>
                      <input
                        type="text"
                        value={selectedBookingVenue.activity_label}
                        disabled
                        className="w-full px-3 py-2 border border-gray-200 rounded-lg bg-gray-50 text-gray-700"
                      />
                    </div>
                  </div>

                  {/* Fecha y hora */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Fecha de juego
                      </label>
                      <input
                        type="date"
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                        min={minDate}
                        value={newBooking.target_date}
                        onChange={(e) => {
                          const v = e.target.value;
                          setNewBooking({
                            ...newBooking,
                            target_date: v && v >= minDate ? v : '',
                          });
                        }}
                      />
                      <p className="mt-1 text-xs text-gray-500">
                        Desde mañana (t+1). El bot busca automáticamente.
                      </p>
                      {/* Recomendaciones de canchas basadas en el día */}
                      {newBooking.target_date && courtStats.length > 0 && (() => {
                        const d = new Date(newBooking.target_date + 'T00:00:00');
                        const dow = d.getDay(); // 0=dom, 1=lun, etc.
                        const dayStats = courtStats.filter(s => s.day_of_week === dow).sort((a, b) => b.pct - a.pct);
                        if (dayStats.length === 0) return null;
                        const dayNames: Record<number, string> = { 0: 'Domingo', 1: 'Lunes', 2: 'Martes', 3: 'Miércoles', 4: 'Jueves', 5: 'Viernes', 6: 'Sábado' };
                        const best = dayStats.find(s => s.pct > 0);
                        if (!best) return null;
                        return (
                          <div className="mt-2 px-3 py-2 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-800">
                            <p className="font-medium">📊 {dayNames[dow]}: mejor opción → Court {best.court_number} ({best.pct}%)</p>
                            <p className="mt-0.5 text-blue-600">⚠️ 2 hrs seguidas bajan la probabilidad.</p>
                            <button
                              type="button"
                              onClick={() => setBookingPanelTab('stats')}
                              className="mt-1 text-blue-600 underline hover:text-blue-800"
                            >
                              Ver estadísticas completas →
                            </button>
                          </div>
                        );
                      })()}
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Bloque horario
                      </label>
                      <select
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                        value={newBooking.start_time}
                        onChange={(e) =>
                          setNewBooking((prev) => ({
                            ...prev,
                            start_time: e.target.value,
                          }))
                        }
                        required
                      >
                        {betterTimeSlots.map((slot) => (
                          <option key={slot.value} value={slot.value}>
                            {slot.label}
                          </option>
                        ))}
                      </select>
                      <p className="mt-1 text-xs text-gray-500">
                        {selectedBookingVenue.key === 'swimming'
                          ? 'Slots cada 10 min (1 hora de sesión).'
                          : 'Bloques disponibles en Better (1 hora).'}
                      </p>
                    </div>
                  </div>

                  {/* Cancha preferida */}
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      {selectedBookingVenue.key === 'swimming' ? 'Lanes preferidas' : 'Canchas preferidas (máx 2)'}
                    </label>
                    {(() => {
                      // Canchas bloqueadas: ya elegidas por OTRA cuenta para el mismo
                      // día/hora/venue/actividad. Se comparan por NÚMERO de cancha (robusto
                      // para todos los venues: Highbury, Indoor, Outdoor, Rosemary) e incluye
                      // las 3 preferencias. Esto evita que dos cuentas tengan la misma
                      // preferencia para el mismo slot (nos trae problemas al reservar).
                      const courtNum = (s?: string | null): string | null => {
                        if (!s) return null;
                        const m = /(\d+)/.exec(s);
                        return m ? m[1] : null;
                      };
                      const blockedNums = new Set<string>();
                      if (newBooking.target_date && newBooking.start_time) {
                        activeRequests
                          .filter(r =>
                            r.target_date === newBooking.target_date &&
                            r.venue_slug === newBooking.venue_slug &&
                            r.activity_slug === newBooking.activity_slug &&
                            String(r.target_start_time).slice(0, 5) === newBooking.start_time &&
                            r.better_account_id !== newBooking.better_account_id
                          )
                          .forEach(r => {
                            [r.preferred_court_name_1, r.preferred_court_name_2, r.preferred_court_name_3]
                              .forEach(c => { const n = courtNum(c); if (n) blockedNums.add(n); });
                          });
                      }
                      // courtNames son los "short" del venue (ej. "Court 7"); mapeamos a número.
                      const blockedCourts = new Set<string>(
                        courtNames.filter(c => { const n = courtNum(c); return n !== null && blockedNums.has(n); })
                      );
                      const availableCourts = courtNames.filter(c => !blockedCourts.has(c));

                      return (
                        <>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <select
                              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                              value={newBooking.preferred_court_name_1}
                              onChange={(e) => setNewBooking({
                                ...newBooking,
                                preferred_court_name_1: e.target.value,
                              })}
                            >
                              <option value="">Elegir 1ª preferencia</option>
                              {availableCourts.map((name) => (
                                <option key={name} value={name}>{name}</option>
                              ))}
                            </select>

                            <select
                              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                              value={newBooking.preferred_court_name_2}
                              onChange={(e) => setNewBooking({
                                ...newBooking,
                                preferred_court_name_2: e.target.value,
                              })}
                            >
                              <option value="">Elegir 2ª preferencia</option>
                              {availableCourts.filter(c => c !== newBooking.preferred_court_name_1).map((name) => (
                                <option key={name} value={name}>{name}</option>
                              ))}
                            </select>
                          </div>
                          {blockedCourts.size > 0 && (
                            <p className="mt-1 text-xs text-amber-700">
                              🔒 Bloqueadas por otros: {[...blockedCourts].join(', ')}
                            </p>
                          )}
                          <p className="mt-1 text-xs text-gray-500">
                            Intenta las 2 preferidas primero. Si no hay, el bot toma cualquier cancha disponible.
                          </p>
                        </>
                      );
                    })()}

                    {/* Conflict detection: warn if another player has same date/time/venue */}
                    {(() => {
                      if (!newBooking.target_date || !newBooking.start_time) return null;
                      const myPrefs = [newBooking.preferred_court_name_1, newBooking.preferred_court_name_2, newBooking.preferred_court_name_3].filter(Boolean);
                      const conflicts = activeRequests.filter(r => 
                        r.target_date === newBooking.target_date &&
                        r.venue_slug === newBooking.venue_slug &&
                        String(r.target_start_time).slice(0,5) === newBooking.start_time &&
                        r.profile_id !== currentUser?.id
                      );
                      if (conflicts.length === 0) return null;
                      const overlapping = conflicts.filter(r => {
                        const theirPrefs = [r.preferred_court_name_1, r.preferred_court_name_2, r.preferred_court_name_3].filter(Boolean);
                        return myPrefs.some(p => theirPrefs.includes(p));
                      });
                      const names = conflicts.map(r => {
                        const acc = bookingAccounts.find(a => a.id === r.better_account_id);
                        return acc?.label || 'Otro jugador';
                      });
                      const theirCourts = [...new Set(conflicts.flatMap(r => 
                        [r.preferred_court_name_1, r.preferred_court_name_2, r.preferred_court_name_3]
                          .filter(Boolean)
                          .map(c => c.replace('Highbury Fields Tennis ', '').replace('Reservoir Open Water Swimming ', ''))
                      ))];
                      if (overlapping.length > 0) {
                        return (
                          <div className="mt-2 px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
                            <p className="font-medium">🚨 Tope de canchas</p>
                            <p className="mt-0.5 text-xs">
                              {names.join(', ')} tiene{names.length === 1 ? '' : 'n'} reserva para el mismo día/hora con canchas que se solapan ({theirCourts.join(', ')}).
                              Elige otras canchas para evitar conflictos.
                            </p>
                          </div>
                        );
                      }
                      return (
                        <div className="mt-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-800">
                          <p className="font-medium">⚠️ Mismo horario</p>
                          <p className="mt-0.5 text-xs">
                            {names.join(', ')} también {names.length === 1 ? 'tiene' : 'tienen'} reserva para el mismo día/hora. Sus preferencias: {theirCourts.join(', ') || '—'}.
                          </p>
                        </div>
                      );
                    })()}
                  </div>

                  <div className="pt-2">
                    <button
                      type="submit"
                      disabled={savingBooking}
                      className="inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-lg shadow-sm text-white bg-emerald-600 hover:bg-emerald-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-emerald-500 disabled:opacity-60"
                    >
                      {savingBooking ? 'Guardando…' : 'Crear reserva automática'}
                    </button>
                  </div>
                </form>
              </div>

              {/* LISTAS DERECHA */}
              <div className="space-y-4">
                <div className="border border-green-200 rounded-xl p-4 bg-green-50/50">
                  <h3 className="font-semibold text-gray-800 mb-2">
                    Bookings activos
                  </h3>
                  {visibleActiveRequests.length === 0 ? (
                    <p className="text-sm text-gray-600">
                      No hay reservas automáticas activas.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead className="bg-green-50 text-gray-700">
                          <tr>
                            <th className="px-2 py-2 text-center">Fecha</th>
                            <th className="px-2 py-2 text-center">Cuenta</th>
                            <th className="px-2 py-2 text-center">Hora</th>
                            <th className="px-2 py-2 text-center">Preferencias</th>
                            <th className="px-2 py-2 text-center">Estado</th>
                            <th className="px-2 py-2 text-center">Info</th>
                            <th className="px-2 py-2 text-center">Acciones</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y">
                          {[...visibleActiveRequests].sort((a, b) => {
                            const dateComp = (a.target_date || '').localeCompare(b.target_date || '');
                            if (dateComp !== 0) return dateComp;
                            const accA = bookingAccounts.find(x => x.id === a.better_account_id)?.label || '';
                            const accB = bookingAccounts.find(x => x.id === b.better_account_id)?.label || '';
                            const playerComp = accA.localeCompare(accB);
                            if (playerComp !== 0) return playerComp;
                            return (a.target_start_time || '').localeCompare(b.target_start_time || '');
                          }).map((req) => {
                            const account = bookingAccounts.find(a => a.id === req.better_account_id);
                            const canCancel = canManageBookingAccount(req.better_account_id);
                            return (
                              <tr key={req.id} className="bg-white hover:bg-gray-50">
                                <td className="px-2 py-2 whitespace-nowrap text-center font-medium">{tituloFechaEs(req.target_date)}</td>
                                <td className="px-2 py-2 whitespace-nowrap text-center">{account?.label?.split(' ')[0] ?? '—'}</td>
                                <td className="px-2 py-2 whitespace-nowrap text-center">{req.target_start_time?.slice(0, 5) ?? '—'}</td>
                                <td className="px-2 py-2 whitespace-nowrap text-center">
                                  {joinCourtsShort(req.preferred_court_name_1, req.preferred_court_name_2, req.preferred_court_name_3)}
                                </td>
                                <td className="px-2 py-2 whitespace-nowrap text-center">
                                  {shortStatus(req.status)}
                                </td>
                                <td className="px-2 py-2 text-center">
                                  {(req.last_error || req.booked_court_name) ? (
                                    <details>
                                      <summary className="cursor-pointer select-none text-blue-600 hover:text-blue-800">ver</summary>
                                      <div className="mt-1 text-gray-600 text-left space-y-0.5">
                                        {req.last_error && <div>⚠️ {req.last_error}</div>}
                                        {req.booked_court_name && <div>✅ {req.booked_court_name}</div>}
                                      </div>
                                    </details>
                                  ) : (
                                    <span className="text-gray-500">—</span>
                                  )}
                                </td>
                                <td className="px-2 py-2 whitespace-nowrap text-center">
                                  {canCancel && (
                                    <button
                                      onClick={() => handleCancelBooking(req)}
                                      className="text-xs px-2 py-1 rounded-md border border-red-200 text-red-600 hover:bg-red-50 transition"
                                    >
                                      Cancelar
                                    </button>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>
            <div className="mt-4 border border-gray-200 rounded-xl p-4 bg-white">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-2">
                <h3 className="font-semibold text-gray-800">
                  Historial de bookings
                </h3>

                <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
                  <select
                    className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
                    value={bookingHistoryPlayerFilter}
                    onChange={(e) => setBookingHistoryPlayerFilter(e.target.value)}
                  >
                    <option value="mine">Mis bookings</option>
                    <option value="all">Todos</option>
                    {bookingAccounts.filter(a => a.owner_profile_id !== currentUser?.id).map(acc => (
                      <option key={acc.id} value={acc.id}>{acc.label}</option>
                    ))}
                  </select>

                  <select
                    className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
                    value={bookingHistoryStatusFilter}
                    onChange={(e) =>
                      setBookingHistoryStatusFilter(
                        e.target.value as 'all' | 'BOOKED' | 'CANCELLED' | 'EXPIRED' | 'CLOSED' | 'FAILED'
                      )
                    }
                  >
                    <option value="all">Todos los estados</option>
                    <option value="BOOKED">Reservado</option>
                    <option value="CANCELLED">Cancelado</option>
                    <option value="EXPIRED">Expirado</option>
                    <option value="CLOSED">Cerrado</option>
                    <option value="FAILED">Fallido</option>
                  </select>

                  <select
                    className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
                    value={bookingHistoryLimit}
                    onChange={(e) =>
                      setBookingHistoryLimit(
                        e.target.value as '5' | '10' | '20' | 'all'
                      )
                    }
                  >
                    <option value="5">Últimos 5</option>
                    <option value="10">Últimos 10</option>
                    <option value="20">Últimos 20</option>
                    <option value="all">Todos</option>
                  </select>
                </div>
              </div>
              {limitedHistoricalRequests.length === 0 ? (
                <p className="text-sm text-gray-600">
                  Aún no hay historial de reservas.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 text-gray-700">
                      <tr>
                        <th className="px-3 py-2 text-left">Fecha</th>
                        <th className="px-3 py-2 text-left">Hora</th>
                        <th className="px-3 py-2 text-left">Cuenta</th>
                        <th className="px-3 py-2 text-left">Cancha</th>
                        <th className="px-3 py-2 text-left">Estado</th>
                        <th className="px-3 py-2 text-left">Detalles</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {limitedHistoricalRequests.map((req) => {
                        const account = bookingAccounts.find(a => a.id === req.better_account_id);
                        return (
                          <tr key={req.id} className="bg-white">
                            <td className="px-3 py-2 whitespace-nowrap">{tituloFechaEs(req.target_date)}</td>
                            <td className="px-3 py-2 whitespace-nowrap">{formatTimeRange(req)}</td>
                            <td className="px-3 py-2 whitespace-nowrap">{account?.label ?? '—'}</td>

                            {/* Cancha (número corto) */}
                            <td className="px-3 py-2 whitespace-nowrap">
                              {shortCourt(req.booked_court_name || req.preferred_court_name_1) || '—'}
                            </td>

                            {/* Estado corto */}
                            <td className="px-3 py-2 whitespace-nowrap">
                              {shortStatus(req.status)}
                            </td>

                            {/* Detalles expandibles */}
                            <td className="px-3 py-2">
                              <details>
                                <summary className="cursor-pointer select-none text-xs text-gray-600">ver</summary>
                                <div className="mt-2 text-xs text-gray-600 space-y-1">
                                  {req.last_error && <div>Último: {req.last_error}</div>}
                                  {req.booked_court_name && <div>Reservado: {req.booked_court_name}</div>}
                                  {req.booked_slot_start && <div>Inicio: {req.booked_slot_start}</div>}
                                  {req.booked_slot_end && <div>Fin: {req.booked_slot_end}</div>}
                                  <div>
                                    Preferidas: {[req.preferred_court_name_1, req.preferred_court_name_2, req.preferred_court_name_3]
                                      .filter(Boolean)
                                      .join(' · ') || '—'}
                                  </div>
                                </div>
                              </details>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
          )}

            {/* TAB: Disponibilidad */}
            {bookingPanelTab === 'stats' && (
              <div>
                <div className="mb-4">
                  <h2 className="text-xl font-bold text-gray-800">📊 Disponibilidad de canchas</h2>
                  <p className="mt-1 text-sm text-gray-500">
                    Probabilidad de que cada cancha esté disponible al momento del release (22:00), basado en datos históricos.
                  </p>
                </div>

                {courtStats.length === 0 ? (
                  <p className="text-sm text-gray-600 py-8 text-center">Cargando datos de disponibilidad...</p>
                ) : (
                  <div className="space-y-6">
                    {[1, 2, 3, 4, 5, 6, 0].map(dow => {
                      const dayNames: Record<number, string> = { 0: 'Domingo', 1: 'Lunes', 2: 'Martes', 3: 'Miércoles', 4: 'Jueves', 5: 'Viernes', 6: 'Sábado' };
                      const dayStats = courtStats.filter(s => s.day_of_week === dow).sort((a, b) => b.pct - a.pct);
                      if (dayStats.length === 0) return null;

                      const recommended = dayStats.filter(s => s.pct >= 70);
                      const possible = dayStats.filter(s => s.pct >= 30 && s.pct < 70);
                      const difficult = dayStats.filter(s => s.pct > 0 && s.pct < 30);
                      const classes = dayStats.filter(s => s.pct === 0);

                      return (
                        <div key={dow} className="border border-gray-200 rounded-xl overflow-hidden">
                          <div className="bg-gray-50 px-4 py-2.5 border-b border-gray-200">
                            <h3 className="font-semibold text-gray-800">{dayNames[dow]}</h3>
                          </div>
                          <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                            {recommended.length > 0 && (
                              <div>
                                <p className="text-xs font-medium text-green-700 mb-1">✅ Recomendada (&gt;70%)</p>
                                <div className="space-y-1">
                                  {recommended.map(s => (
                                    <div key={s.court_number} className="flex items-center justify-between text-xs bg-green-50 rounded px-2 py-1">
                                      <span>Court {s.court_number}</span>
                                      <span className="font-bold text-green-700">{s.pct}%</span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                            {possible.length > 0 && (
                              <div>
                                <p className="text-xs font-medium text-amber-700 mb-1">⚠️ Posible (30-70%)</p>
                                <div className="space-y-1">
                                  {possible.map(s => (
                                    <div key={s.court_number} className="flex items-center justify-between text-xs bg-amber-50 rounded px-2 py-1">
                                      <span>Court {s.court_number}</span>
                                      <span className="font-bold text-amber-700">{s.pct}%</span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                            {difficult.length > 0 && (
                              <div>
                                <p className="text-xs font-medium text-red-700 mb-1">❌ Difícil (&lt;30%)</p>
                                <div className="space-y-1">
                                  {difficult.map(s => (
                                    <div key={s.court_number} className="flex items-center justify-between text-xs bg-red-50 rounded px-2 py-1">
                                      <span>Court {s.court_number}</span>
                                      <span className="font-bold text-red-700">{s.pct}%</span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                            {classes.length > 0 && (
                              <div>
                                <p className="text-xs font-medium text-gray-500 mb-1">🚫 Clases (0%)</p>
                                <div className="space-y-1">
                                  {classes.map(s => (
                                    <div key={s.court_number} className="flex items-center justify-between text-xs bg-gray-100 rounded px-2 py-1">
                                      <span>Court {s.court_number}</span>
                                      <span className="font-bold text-gray-500">0%</span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

          </section>
        </div>

        {renderNotifs()}
      </div>
    );
  }

  // 🏆 Finals Preview — accesible via /#finals-preview (solo admin)
  if (showFinalsPreview && currentUser?.role === 'admin') {
    const closeFinals = () => {
      window.location.hash = '';
      setShowFinalsPreview(false);
    };
    return (
      <div className="min-h-screen bg-gradient-to-br from-emerald-700 via-emerald-800 to-emerald-900">
        {renderAppHeader('🏆 Finals Preview', '← Volver', closeFinals)}
        {renderNavMenu()}
        <FinalsPreview hideHeader onBack={closeFinals} />
      </div>
    );
  }

  // 🐐 GOAT Registration — accesible via /#goat
  if (showGoatPage) {
    return (
      <GoatRegistration
        currentUser={currentUser}
        onBack={() => {
          window.location.hash = '';
          setShowGoatPage(false);
        }}
      />
    );
  }

  // 🌲 Forest Cup Registration — accesible via /#forest-cup-registro
  if (showForestCupPage) {
    return (
      <ForestCupRegistration
        isOpen={tournaments.some(t => t.id === 'ce2b5e25-ff7b-4222-bf4c-c70aa8f5c6a2' && isRegistrationOpen(t))}
        currentUser={currentUser}
        onBack={() => {
          window.location.hash = '';
          setShowForestCupPage(false);
        }}
      />
    );
  }

  // 🎾 Live Scoreboard — accesible via /#live/match/:id (anyone can view, login only for editing)
  if (liveMatchId) {
    return (
      <LiveScoreboard
        matchId={liveMatchId}
        currentUser={sessionUser ?? null}
        currentProfile={currentUser ?? null}
        onBack={() => {
          window.location.hash = '';
          setLiveMatchId(null);
        }}
      />
    );
  }

  if (showAdminDashboard && canSeeDashboard) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-emerald-700 via-emerald-800 to-emerald-900">
        {renderAppHeader('📊 Dashboard Admin', '← Volver', () => setShowAdminDashboard(false))}
        {renderNavMenu()}
      <AdminDashboard
        hideHeader
        tournaments={tournaments}
        divisions={divisions}
        matches={matches}
        registrations={registrations}
        profiles={profiles}
        onBack={() => setShowAdminDashboard(false)}
        isOrganizer={isOrganizer}
        isAdmin={currentUser?.role === 'admin'}
        onDataChanged={reloadOrganizerData}
        onEditSchedule={openEditSchedule}
        onEditResult={openEditResult}
      />
      </div>
    );
  }

  if (showBuscarClases && currentUser?.id === BUSCAR_CLASES_ALLOWED_ID) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-emerald-700 via-emerald-800 to-emerald-900">
        {renderAppHeader('🎾 Buscar clases', '← Volver', () => setShowBuscarClases(false))}
        {renderNavMenu()}
        <BuscarClases hideHeader onBack={() => setShowBuscarClases(false)} currentUserId={currentUser?.id ?? null} />
      </div>
    );
  }

  if (showCourtFinder && currentUser?.id === BUSCAR_CLASES_ALLOWED_ID) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-emerald-700 via-emerald-800 to-emerald-900">
        {renderAppHeader('Buscador de canchas', '← Volver', () => setShowCourtFinder(false))}
        {renderNavMenu()}
        <div className="p-4 sm:p-6">
          <div className="bg-white rounded-xl shadow-lg overflow-hidden">
            <CourtFinder onBack={() => setShowCourtFinder(false)} currentUserId={currentUser?.id ?? null} isAdmin={currentUser?.role === 'admin'} profiles={profiles} />
          </div>
        </div>
      </div>
    );
  }

  if (showMarcador && currentUser) {
    // StreamingGuide as a sub-view within Marcador
    if (showStreamingGuide && currentUser.role === 'admin') {
      return (
      <div className="min-h-screen bg-gradient-to-br from-emerald-700 via-emerald-800 to-emerald-900">
        {renderAppHeader('📺 Guía de Streaming', '← Volver', () => setShowStreamingGuide(false))}
        {renderNavMenu()}
        <StreamingGuide hideHeader onBack={() => setShowStreamingGuide(false)} />
      </div>
      );
    }

    return (
      <div className="min-h-screen bg-gradient-to-br from-emerald-700 via-emerald-800 to-emerald-900">
        <header className="bg-white shadow-lg sticky top-0 z-10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowNavMenu(v => !v)}
                  className="p-3 sm:p-2 rounded-full hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0"
                  aria-label="Abrir menú"
                >
                  <svg className="w-7 h-7 sm:w-6 sm:h-6 text-gray-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16"/>
                  </svg>
                </button>
                <img src="/ppc-logo.png" alt="PPC Logo" className="w-auto h-10 sm:h-12 md:h-14 lg:h-16 object-contain" />
                <div className="ml-2">
                  <button
                    type="button"
                    onClick={() => setShowMarcador(false)}
                    className="text-emerald-700 hover:text-emerald-900 font-semibold text-sm mb-0.5 flex items-center gap-1"
                  >
                    ← Volver
                  </button>
                  <div className="flex items-center gap-2">
                    <h1 className="text-2xl sm:text-3xl font-bold text-gray-800">Marcador</h1>
                    <span className="text-xs bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full font-bold uppercase tracking-wider">Beta</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </header>
        {renderNavMenu()}
        <div className="max-w-4xl mx-auto px-4 py-4">
          {/* Show tabs only for admins/players, spectators get clean live view */}
          {(() => {
            const isParticipant = currentUser.role === 'admin' ||
              registrations.some(r => r.profile_id === currentUser.id);

            if (!isParticipant) {
              // Spectator view: just live score + Twitch, clean and simple
              return (
                <div className="space-y-4">
                  <LiveMatchBanner currentProfile={currentUser} />
                  <div className={`backdrop-blur-sm rounded-2xl border overflow-hidden ${twitchLive ? 'bg-red-900/20 border-red-500/40' : 'bg-white/10 border-white/20'}`}>
                    <button
                      onClick={() => setShowTwitch(!showTwitch)}
                      className="w-full p-3 flex items-center justify-between hover:bg-white/5 transition"
                    >
                      <span className="flex items-center gap-2">
                        {twitchLive && <span className="animate-pulse text-red-400">●</span>}
                        <span className={`text-sm font-semibold ${twitchLive ? 'text-red-300' : 'text-white/80'}`}>
                          {twitchLive ? '🔴 LIVE — PintaPost TV' : '📺 PintaPost TV'}
                        </span>
                      </span>
                      <div className="flex items-center gap-2">
                        <a
                          href="https://twitch.tv/pintaposttv"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-purple-200 text-xs hover:underline"
                          onClick={(e) => e.stopPropagation()}
                        >
                          Abrir en Twitch ↗
                        </a>
                        <span className={`text-white/70 text-xs transition-transform ${showTwitch ? 'rotate-180' : ''}`}>▼</span>
                      </div>
                    </button>
                    {showTwitch && (
                      <div style={{ aspectRatio: '16/9' }}>
                        <iframe
                          src="https://player.twitch.tv/?channel=pintaposttv&parent=ppctennis.vercel.app&parent=localhost"
                          width="100%"
                          height="100%"
                          allowFullScreen
                          style={{ border: 0 }}
                        />
                      </div>
                    )}
                  </div>
                </div>
              );
            }

            // Participant view: full tabs
            return (
              <>
          {/* Tab navigation */}
          <div className="flex gap-1 mb-4 bg-white/5 rounded-xl p-1">
            {[
              { id: "live", label: "🔴 En Vivo" },
              { id: "play", label: "🎾 Jugar" },
              { id: "history", label: "📊 Historial" },
              { id: "garmin", label: "⌚ Garmin" },
            ].map(tab => (
              <button
                key={tab.id}
                onClick={() => setMarcadorTab(tab.id)}
                className={`flex-1 py-2 px-2 rounded-lg text-xs font-semibold transition ${
                  marcadorTab === tab.id
                    ? "bg-white/20 text-white shadow-sm"
                    : "text-white/50 hover:text-white/70 hover:bg-white/5"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Tab content */}
          <div className="space-y-4">
            {marcadorTab === "live" && (
              <div className="space-y-3">
                <LiveMatchBanner currentProfile={currentUser} />
                {/* Twitch embed — collapsible, auto-shows when live */}
                <div className={`backdrop-blur-sm rounded-2xl border overflow-hidden ${twitchLive ? 'bg-red-900/20 border-red-500/40' : 'bg-white/10 border-white/20'}`}>
                  <button
                    onClick={() => setShowTwitch(!showTwitch)}
                    className="w-full p-3 flex items-center justify-between hover:bg-white/5 transition"
                  >
                    <span className="flex items-center gap-2">
                      {twitchLive && <span className="animate-pulse text-red-400">●</span>}
                      <span className={`text-sm font-semibold ${twitchLive ? 'text-red-300' : 'text-white/80'}`}>
                        {twitchLive ? '🔴 LIVE — PintaPost TV' : '📺 PintaPost TV'}
                      </span>
                    </span>
                    <div className="flex items-center gap-2">
                      <a
                        href="https://twitch.tv/pintaposttv"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-purple-200 text-xs hover:underline"
                        onClick={(e) => e.stopPropagation()}
                      >
                        Abrir en Twitch ↗
                      </a>
                      <span className={`text-white/70 text-xs transition-transform ${showTwitch ? 'rotate-180' : ''}`}>▼</span>
                    </div>
                  </button>
                  {showTwitch && (
                    <div style={{ aspectRatio: '16/9' }}>
                      <iframe
                        src="https://player.twitch.tv/?channel=pintaposttv&parent=ppctennis.vercel.app&parent=localhost"
                        width="100%"
                        height="100%"
                        allowFullScreen
                        style={{ border: 0 }}
                      />
                    </div>
                  )}
                </div>
                {/* Streaming guide link — admin only */}
                {currentUser.role === 'admin' && (
                  <button
                    onClick={() => setShowStreamingGuide(true)}
                    className="w-full text-left bg-white/5 backdrop-blur-sm rounded-xl p-3 border border-white/10 hover:bg-white/10 transition flex items-center gap-2"
                  >
                    <span className="text-white/60">📺</span>
                    <span className="text-sm font-medium text-white/70">Guía de Streaming (OBS/PRISM)</span>
                    <span className="ml-auto text-white/70 text-xs">→</span>
                  </button>
                )}
              </div>
            )}

            {marcadorTab === "play" && (
              <div className="bg-white/10 backdrop-blur-sm rounded-2xl p-5 border border-white/20">
                <h2 className="text-lg font-bold text-white mb-2">🎾 Amistoso</h2>
                <p className="text-white/70 text-sm mb-4">Lleva el marcador de un partido amistoso. No se guarda en las tablas oficiales.</p>
                <FriendlyMatchCreator
                  profiles={profiles}
                  currentUser={currentUser}
                />
              </div>
            )}

            {marcadorTab === "history" && (
              <MatchAnalytics currentUser={currentUser} />
            )}

            {marcadorTab === "garmin" && (
              <div className="bg-white/10 backdrop-blur-sm rounded-2xl p-5 border border-white/20">
                <h2 className="text-lg font-bold text-white mb-2">⌚ Garmin Watch</h2>
                <p className="text-white/70 text-sm mb-3">Lleva el marcador desde tu reloj. Los puntos se sincronizan en tiempo real con la web.</p>
                <GarminPairSection currentUser={currentUser} supabase={supabase} />
              </div>
            )}
          </div>
              </>
            );
          })()}
        </div>
      </div>
    );
  }

  if (showMap) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-emerald-700 via-emerald-800 to-emerald-900">
        <header className="bg-white shadow-lg sticky top-0 z-10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowNavMenu(v => !v)}
                  className="p-3 sm:p-2 rounded-full hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0"
                  aria-label="Abrir menú"
                >
                  <svg className="w-7 h-7 sm:w-6 sm:h-6 text-gray-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16"/>
                  </svg>
                </button>
                <img src="/ppc-logo.png" alt="PPC Logo" className="w-auto h-10 sm:h-12 md:h-14 lg:h-16 object-contain" />
                <div className="ml-2">
                  <button
                    type="button"
                    onClick={() => setShowMap(false)}
                    className="text-emerald-700 hover:text-emerald-900 font-semibold text-sm mb-0.5 flex items-center gap-1"
                  >
                    ← Volver al menú principal
                  </button>
                  <h1 className="text-2xl sm:text-3xl font-bold text-gray-800">Encontrar Cancha</h1>
                </div>
              </div>
              {currentUser && (
                <div className="flex items-center gap-2 md:gap-4">
                  <button
                    type="button"
                    onClick={goToMyPlayerProfile}
                    className="min-w-0 max-w-[58vw] md:max-w-none text-right hover:opacity-80 transition hidden sm:block"
                  >
                    <p className="truncate font-semibold text-gray-800">{uiName(currentUser.name)}</p>
                    <p className="truncate text-sm text-gray-600">{currentUserLatestTournamentName}</p>
                  </button>
                  <button
                    type="button"
                    onClick={goToMyPlayerProfile}
                    className="rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 shrink-0"
                    aria-label="Ir a mi perfil"
                  >
                    <img
                      src={avatarSrc(currentUser)}
                      onError={(e) => { (e.currentTarget as HTMLImageElement).src = '/default-avatar.png'; }}
                      alt="Profile"
                      className="h-10 w-10 rounded-full object-cover ring-1 ring-gray-200 hover:opacity-90 transition"
                    />
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        {renderNavMenu()}
        <FindTennisCourt onBack={() => setShowMap(false)} />
      </div>
    );
  }

  if (showHistoricTournaments) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-emerald-700 via-emerald-800 to-emerald-900">
        {/* ── Sticky header ── */}
        <header className="bg-white shadow-lg sticky top-0 z-10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowNavMenu(v => !v)}
                  className="p-3 sm:p-2 rounded-full hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0"
                  aria-label="Abrir menú"
                >
                  <svg className="w-7 h-7 sm:w-6 sm:h-6 text-gray-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16"/>
                  </svg>
                </button>
                <img src="/ppc-logo.png" alt="PPC Logo" className="w-auto h-10 sm:h-12 md:h-14 lg:h-16 object-contain" />
                <div className="ml-2">
                  <button
                    type="button"
                    onClick={() => setShowHistoricTournaments(false)}
                    className="text-emerald-700 hover:text-emerald-900 font-semibold text-sm mb-0.5 flex items-center gap-1"
                  >
                    ← Volver al menú principal
                  </button>
                  <h1 className="text-2xl sm:text-3xl font-bold text-gray-800">Torneos Históricos</h1>
                </div>
              </div>
              {currentUser && (
                <div className="flex items-center gap-2 md:gap-4">
                  <button
                    type="button"
                    onClick={goToMyPlayerProfile}
                    className="min-w-0 max-w-[58vw] md:max-w-none text-right hover:opacity-80 transition hidden sm:block"
                  >
                    <p className="truncate font-semibold text-gray-800">{uiName(currentUser.name)}</p>
                    <p className="truncate text-sm text-gray-600">{currentUserLatestTournamentName}</p>
                  </button>
                  <button
                    type="button"
                    onClick={goToMyPlayerProfile}
                    className="rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 shrink-0"
                    aria-label="Ir a mi perfil"
                  >
                    <img
                      src={avatarSrc(currentUser)}
                      onError={(e) => { (e.currentTarget as HTMLImageElement).src = '/default-avatar.png'; }}
                      alt="Profile"
                      className="h-10 w-10 rounded-full object-cover ring-1 ring-gray-200 hover:opacity-90 transition"
                    />
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        {renderNavMenu()}

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

          {/* ── Tabs ── */}
          <div className="flex flex-wrap justify-center gap-2 mb-8">
            {([
              { key: 'men',          label: 'Hombres' },
              { key: 'women',        label: 'Mujeres' },
              { key: 'other',        label: 'Otros Formatos' },
              { key: 'calibrations', label: 'Calibraciones' },
            ] as const).map(tab => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setHistoricTab(tab.key)}
                className={`px-5 py-2.5 rounded-full text-sm font-semibold transition ${
                  historicTab === tab.key
                    ? 'bg-white text-slate-900 shadow'
                    : 'bg-white/10 text-white border border-white/20 hover:bg-white/20'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* ── Grid ── */}
          {activeHistoricTournaments.length === 0 ? (
            <div className="rounded-2xl bg-white/10 border border-white/20 p-10 text-center">
              <p className="text-white/80 text-sm">No hay torneos en esta categoría todavía.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {activeHistoricTournaments.map(tournament => {
                const tournamentRegistrations = registrations.filter(r => r.tournament_id === tournament.id);
                const participantCount = tournament.id === '2606f3ec-6145-47b0-9536-3e91ac04b02d' ? 32 : tournamentRegistrations.length;
                const tournamentMatches = matches.filter(m => m.tournament_id === tournament.id);
                const allScheduled = tournamentMatches.filter(m => m.status === 'scheduled' && isTodayOrFuture(m.date));
                const totalPints = tournamentMatches.reduce((sum, m) => sum + Number(m.player1_pints ?? 0) + Number(m.player2_pints ?? 0), 0);

                return (
                  <div
                    key={tournament.id}
                    className="bg-white rounded-2xl shadow-lg overflow-hidden cursor-pointer hover:shadow-xl transition duration-300"
                    onClick={() => { setSelectedTournament(tournament); setShowHistoricTournaments(false); setCameFromHistoric(true); }}
                  >
                    <div className="p-6">
                      <div className="flex items-center gap-4 mb-6">
                        <div className="w-14 h-14 flex items-center justify-center shrink-0">
                          <img
                            src={tournamentLogoSrc(tournament.name)}
                            alt={`${tournament.name} logo`}
                            className="max-h-full max-w-full object-contain"
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <h3 className="text-xl font-bold text-gray-800 leading-tight">{tournament.name}</h3>
                          <p className="text-gray-500 text-sm mt-0.5">
                            {tournament.start_date ? new Date(tournament.start_date).getFullYear() : ''}
                            {tournament.end_date && tournament.start_date !== tournament.end_date
                              ? ` – ${new Date(tournament.end_date).getFullYear()}` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div className="text-center p-3 bg-gray-50 rounded-lg">
                          <div className="text-2xl font-bold font-display text-emerald-700">{participantCount}</div>
                          <div className="text-sm text-gray-600">Jugadores</div>
                        </div>
                        <div className="text-center p-3 bg-gray-50 rounded-lg">
                          <div className="text-2xl font-bold font-display text-emerald-700">{tournamentMatches.length}</div>
                          <div className="text-sm text-gray-600">Partidos</div>
                        </div>
                        <div className="text-center p-3 bg-gray-50 rounded-lg">
                          <div className="text-2xl font-bold font-display text-emerald-700">{totalPints}</div>
                          <div className="text-sm text-gray-600">Pintas</div>
                        </div>
                        <div className="text-center p-3 bg-gray-50 rounded-lg">
                          <div className="text-2xl font-bold font-display text-emerald-700">{allScheduled.length}</div>
                          <div className="text-sm text-gray-600">Próximos</div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        {renderNotifs()}
      </div>
    );
  }

  if (!selectedTournament) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-emerald-700 via-emerald-800 to-emerald-900">
        {/* 🎾 Banner de partidos en vivo */}
        <LiveMatchBanner currentProfile={currentUser} />
        <header className="bg-white shadow-lg sticky top-0 z-10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                {/* Hamburger — opens nav drawer */}
                <button
                  type="button"
                  onClick={() => setShowNavMenu(v => !v)}
                  className="p-3 sm:p-2 rounded-full hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0"
                  aria-label="Abrir menú"
                  title="Menú"
                >
                  <svg className="w-7 h-7 sm:w-6 sm:h-6 text-gray-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16"/>
                  </svg>
                </button>
                <img src="/ppc-logo.png" alt="PPC Logo" className="w-auto h-10 sm:h-12 md:h-14 lg:h-16 object-contain" />
              </div>
              {currentUser && (
                <div className="flex items-center gap-2 md:gap-4">
                  <button
                    type="button"
                    onClick={goToMyPlayerProfile}
                    className="min-w-0 max-w-[58vw] md:max-w-none text-right hover:opacity-80 transition"
                  >
                    <p className="truncate font-semibold text-gray-800">{uiName(currentUser.name)}</p>
                    <p className="truncate text-sm text-gray-600">
                      {currentUserLatestTournamentName}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={goToMyPlayerProfile}
                    className="rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 shrink-0"
                    aria-label="Ir a mi perfil de jugador"
                    title="Ir a mi perfil de jugador"
                  >
                    <img
                      src={avatarSrc(currentUser)}
                      onError={(e) => { (e.currentTarget as HTMLImageElement).src = '/default-avatar.png'; }}
                      alt="Profile"
                      className="h-10 w-10 rounded-full object-cover ring-1 ring-gray-200 hover:opacity-90 transition"
                    />
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        {renderNavMenu()}

        {/* Hero con foto de fondo (alertas + Bienvenidos + inscripciones) */}
        <section className="relative overflow-hidden">
          {/* Foto + overlays; la máscara funde el borde inferior con el verde de la web */}
          <div className="absolute inset-0 [mask-image:linear-gradient(to_bottom,black_70%,transparent)] [-webkit-mask-image:linear-gradient(to_bottom,black_70%,transparent)]">
            <img
              src={HOME_HERO_PHOTO}
              alt=""
              aria-hidden="true"
              fetchPriority="high"
              className="absolute inset-0 w-full h-full object-cover object-[center_62%]"
            />
            {/* Oscurece arriba (texto sobre el cielo) y un poco abajo (tarjeta de inscripciones) */}
            <div className="absolute inset-0 bg-gradient-to-b from-black/65 via-black/30 to-black/40" />
          </div>

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 pb-4 sm:pb-8 min-h-[420px] sm:min-h-[400px] lg:min-h-[400px] flex flex-col justify-between">
          <div>
        {/* Push notification opt-in banner */}
        {currentUser && pushSupported && pushPermission === 'default' && !pushSubscribed && !pushBannerDismissed && (
          <div className="mb-6">
            <div className="bg-white/90 backdrop-blur rounded-xl shadow-md p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="text-2xl shrink-0">🔔</span>
                <p className="text-sm text-gray-700">Recibe alertas cuando te agendan un partido o cargan un resultado.</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={pushSubscribe}
                  disabled={pushLoading}
                  className="px-4 py-2 bg-emerald-600 text-white text-sm font-medium rounded-lg hover:bg-emerald-700 transition disabled:opacity-50"
                >
                  {pushLoading ? '...' : 'Activar'}
                </button>
                <button
                  type="button"
                  onClick={() => setPushBannerDismissed(true)}
                  className="p-1 text-gray-500 hover:text-gray-600"
                  aria-label="Cerrar"
                >
                  ✕
                </button>
              </div>
            </div>
          </div>
        )}
          <div className="relative isolate text-center pt-6 sm:pt-8 mb-8">
            {/* Scrim suave solo detrás del texto (no oscurece a la gente) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 -inset-y-4 -z-10 bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.45),transparent_70%)]"
            />
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-white mb-4 text-balance [text-shadow:0_2px_12px_rgba(0,0,0,0.6)]">
              Bienvenidos a la Pinta Post Championship
            </h2>
            <p className="text-base sm:text-lg font-medium text-white text-balance [text-shadow:0_1px_2px_rgba(0,0,0,0.85),0_0_14px_rgba(0,0,0,0.55)]">
              Selecciona un torneo para ver divisiones y detalles de jugadores
            </p>
          </div>
          </div>
          {/* Pista para celular: invita a bajar a los torneos */}
          <button
            type="button"
            onClick={() => document.getElementById('torneos')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            className="sm:hidden self-center mt-2 flex flex-col items-center text-white text-sm font-medium [text-shadow:0_1px_3px_rgba(0,0,0,0.8)]"
          >
            Desliza para ver los torneos
            <svg className="w-6 h-6 animate-bounce" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
            </svg>
          </button>
        </div>
        </section>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-8 sm:pt-8">
            {/* Aviso para completar / actualizar la ficha (solo jugadores con torneo activo) */}
        {currentUser && currentUser.role !== 'guest' && registrations.some(r =>
          r.profile_id === currentUser.id &&
          r.status !== 'retired' &&
          tournaments.find(t => t.id === r.tournament_id)?.status === 'active'
        ) && (
          <ProfileNudgeBanner
            userId={currentUser.id}
            card={playerCards.find(pc => pc.profile_id === currentUser.id) ?? null}
            onGo={goToMyFicha}
          />
        )}
            {/* Tournament Selection */}
            <div id="torneos" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mb-8 scroll-mt-20">
            {visibleTournaments.map(tournament => {
              // Get tournament registrations
              const tournamentRegistrations = registrations.filter(r => r.tournament_id === tournament.id && r.status !== 'retired');
              
              // For Andrea Vivaldi, use actual participant count (32) since some joined on the day
              const participantCount = tournament.id === '2606f3ec-6145-47b0-9536-3e91ac04b02d' ? 32 : tournamentRegistrations.length;
              
              // Get tournament matches
              const tournamentMatches = matches.filter(m => m.tournament_id === tournament.id);
              
              // Calculate total pints for the tournament
              const totalPints = tournamentMatches.reduce((sum, match) => 
                sum + (match.player1_had_pint ? match.player1_pints : 0) + 
                (match.player2_had_pint ? match.player2_pints : 0), 0
              );
              
              // Get all scheduled matches for the tournament
              const allScheduled = tournamentMatches.filter(m => m.status === 'scheduled');
              
              return (
                <div 
                  key={tournament.id} 
                  className="bg-white rounded-xl shadow-lg overflow-hidden cursor-pointer hover:shadow-xl transition duration-300" 
                  onClick={() => setSelectedTournament(tournament)}
                >
                  <div className="p-6">
                    <div className="flex items-center gap-3 mb-4">
                      {/* Contenedor cuadrado: asegura tamaño idéntico en todos los logos */}
                      <div className={`shrink-0 flex items-center justify-center h-12 w-12 sm:h-14 sm:w-14 md:h-16 md:w-16 ${/Andrea Vivaldi/i.test(tournament.name) ? 'rounded-full overflow-hidden ring-2 ring-yellow-200' : 'rounded'}`}>
                        <img
                          src={tournamentLogoSrc(tournament.name)}
                          alt={`${tournament.name} logo`}
                          className={/Andrea Vivaldi/i.test(tournament.name) ? "w-full h-full object-cover" : "max-h-full max-w-full object-contain"}
                        />
                      </div>

                      {/* Título arriba, descripción abajo */}
                      <div className="flex-1">
                        <h3 className="text-xl font-bold text-gray-800 leading-tight">{tournament.name}</h3>
                      </div>
                    </div>
                    
                    <div className="grid grid-cols-2 gap-4 mb-4">
                      <div className="text-center p-3 bg-gray-50 rounded-lg">
                        <div className="text-2xl font-bold font-display text-emerald-700">{participantCount}</div>
                        <div className="text-sm text-gray-600">Jugadores</div>
                      </div>
                      <div className="text-center p-3 bg-gray-50 rounded-lg">
                        <div className="text-2xl font-bold font-display text-emerald-700">{tournamentMatches.length}</div>
                        <div className="text-sm text-gray-600">Partidos</div>
                      </div>
                    </div>
                    
                    <div className="grid grid-cols-2 gap-4 mb-4">
                      <div className="text-center p-3 bg-gray-50 rounded-lg">
                        <div className="text-2xl font-bold font-display text-emerald-700">{totalPints}</div>
                        <div className="text-sm text-gray-600">Total de Pintas</div>
                      </div>
                      <div className="text-center p-3 bg-gray-50 rounded-lg">
                        <div className="text-2xl font-bold font-display text-emerald-700">{allScheduled.length}</div>
                        <div className="text-sm text-gray-600">Próximos Partidos</div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          

          {/* Carrusel 3D de fotos de torneos anteriores */}
          {highlightPhotos.length > 0 && (
            <PhotoCarousel3D photos={highlightPhotos} />
          )}


        {showJoinModal && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
            <div className="bg-white rounded-xl shadow-2xl p-8 w-full max-w-md">
              <h2 className="text-2xl font-bold text-gray-800 mb-2">Unirse a un Torneo</h2>
              <p className="text-sm text-gray-500 mb-6">Selecciona en qué torneo y división participarás.</p>
              <div className="space-y-4">
                {/* Selector de Torneo */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Seleccionar Torneo</label>
                  <select
                    value={newRegistration.tournamentId}
                    onChange={(e) => setNewRegistration({ tournamentId: e.target.value, divisionId: '' })}
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg"
                  >
                    <option value="">Seleccionar...</option>
                    {tournaments.filter(t => isRegistrationOpen(t)).map(t => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                  {!tournaments.some(t => isRegistrationOpen(t)) && (
                    <p className="text-xs text-amber-800 mt-2">No hay inscripciones abiertas por ahora.</p>
                  )}
                </div>
                
                {/* Selector de División */}
                {newRegistration.tournamentId && (() => {
                  const availableDivisions = divisions
                    .filter(d => d.tournament_id === newRegistration.tournamentId)
                    .map(d => {
                      const currentCount = registrations.filter(r =>
                        r.division_id === d.id && r.tournament_id === newRegistration.tournamentId && r.status !== 'retired'
                      ).length;
                      const isFull = d.capacity ? currentCount >= d.capacity : false;
                      return { ...d, currentCount, isFull };
                    });

                  const allFull = availableDivisions.every(d => d.isFull);

                  if (allFull && availableDivisions.length > 0) {
                    return (
                      <div className="bg-red-50 border border-red-200 rounded-lg p-4">
                        <p className="text-sm text-red-800 font-medium">No hay cupos disponibles en este torneo.</p>
                        <p className="text-xs text-red-700 mt-1">
                          Envía tu solicitud al grupo de la PPC o contacta al encargado de la web.
                        </p>
                      </div>
                    );
                  }

                  return (
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">Seleccionar División</label>
                      <select
                        value={newRegistration.divisionId}
                        onChange={(e) => setNewRegistration(prev => ({ ...prev, divisionId: e.target.value }))}
                        className="w-full px-4 py-3 border border-gray-300 rounded-lg"
                      >
                        <option value="">Seleccionar...</option>
                        {availableDivisions.map(d => (
                          <option key={d.id} value={d.id} disabled={d.isFull}>
                            {d.name}{d.isFull ? ' (Completa)' : d.capacity ? ` (${d.currentCount}/${d.capacity})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })()}

                {/* Reminder */}
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 mt-2">
                  <p className="text-xs text-amber-800">
                    📋 Recuerda completar tu perfil en <strong>Editar Perfil</strong> (disponibilidad y ubicaciones).
                  </p>
                  <p className="text-xs text-amber-800 mt-1">
                    🎾 Crea tu hoja de perfil en la sección <strong>Ficha</strong> dentro de tu perfil de jugador.
                  </p>
                </div>
                
                {/* Botones de acción */}
                <div className="flex space-x-4 pt-4">
                  {/* Solo mostrar Cancelar si ya tiene al menos un registro (no es usuario nuevo sin torneo) */}
                  {registrations.some(r => r.profile_id === currentUser?.id) ? (
                    <button onClick={() => setShowJoinModal(false)} className="flex-1 bg-gray-500 text-white py-3 rounded-lg font-semibold">Cancelar</button>
                  ) : (
                    <button onClick={handleLogout} className="flex-1 bg-gray-500 text-white py-3 rounded-lg font-semibold text-sm">Cerrar sesión</button>
                  )}
                  <button onClick={handleJoinTournament} className="flex-1 bg-emerald-600 text-white py-3 rounded-lg font-semibold">Unirse</button>
                </div>
              </div>
            </div>
          </div>
        )}



          {socialEvents.length > 0 && (
            <div className="mt-6 mx-auto max-w-2xl">
              <div className="rounded-lg border bg-white p-4 shadow-sm">
                <div className="flex items-center gap-3">
                  <span className="text-2xl">📣</span>
                  <div>
                    <div className="font-semibold text-gray-900">
                      Próximo evento: {socialEvents[0].title}
                    </div>
                    <div className="text-sm text-gray-700">
                      {tituloFechaEs(socialEvents[0].date)}
                      {socialEvents[0].time ? ` · ${socialEvents[0].time}` : ''} 
                      {socialEvents[0].venue ? ` · ${socialEvents[0].venue}` : ''}
                    </div>
                  </div>
                </div>
                <div className="mt-3 flex items-center gap-3">
                  {socialEvents[0].rsvp_url && (
                    <a
                      href={socialEvents[0].rsvp_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center px-3 py-1.5 rounded bg-emerald-600 text-white text-sm hover:bg-emerald-700"
                    >
                      Confirmar asistencia
                    </a>
                  )}
                  {socialEvents[0].image_url && (
                    <img src={socialEvents[0].image_url} alt="Evento" className="h-12 w-auto rounded" />
                  )}
                </div>
              </div>
            </div>
          )}

        </div>
        {renderNotifs()}
      </div>
    );
  }


  if (selectedTournament && selectedTournament.format === 'knockout' && !selectedDivision) {
    const tournamentMatches = matches.filter(m => m.tournament_id === selectedTournament.id    );

    return (
      <div className="flex flex-col">
        <LiveMatchBanner currentProfile={currentUser} />
        {renderAppHeader(
          selectedTournament.name,
          cameFromHistoric ? '← Volver a Torneos Históricos' : '← Volver a torneos',
          () => {
            if (cameFromHistoric) {
              setSelectedTournament(null);
              setShowHistoricTournaments(true);
              setCameFromHistoric(false);
            } else {
              setSelectedTournament(null);
            }
          },
        )}
        {renderNavMenu()}
        <BracketView
          hideBack
          tournament={selectedTournament}
          matches={tournamentMatches}
          profiles={profiles}
          historicPlayers={historicPlayers}
          matchSets={matchSets}
          currentUser={currentUser}
          onBack={() => {
            setSelectedTournament(null);
            setSelectedDivision(null);
            setSelectedPlayer(null);
          }}
          onEditSchedule={openEditSchedule}
          onEditResult={openEditResult}
          canEditSchedule={canEditSchedule}
          onStartLive={(matchId) => {
            window.location.hash = `live/match/${matchId}`;
            setLiveMatchId(matchId);
          }}
        />

        {/* Botón de compartir tabla de partidos de este torneo */}
        <div className="px-4 pb-6 flex justify-end">
          <button
            onClick={shareAllScheduledMatches}
            className="inline-flex items-center gap-2 rounded-full bg-emerald-600 text-white text-xs sm:text-sm font-semibold px-3 sm:px-4 py-1.5 hover:bg-emerald-400 shadow-md"
          >
            {/* Icono estilo WhatsApp */}
            <svg
              className="w-4 h-4 sm:w-5 sm:h-5"
              viewBox="0 0 24 24"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M20.52 3.48A11.9 11.9 0 0012.06 0C5.67 0 .48 5.19.48 11.58c0 2.04.53 4.04 1.54 5.8L0 24l6.8-1.96a11.57 11.57 0 005.26 1.33h.01c6.39 0 11.58-5.19 11.58-11.58 0-3.09-1.2-6-3.4-8.21zM12.06 21.1h-.01a9.5 9.5 0 01-4.84-1.33l-.35-.2-4.03 1.16 1.15-3.93-.23-.4a9.55 9.55 0 01-1.45-5.08c0-5.26 4.28-9.54 9.55-9.54 2.55 0 4.95.99 6.76 2.8a9.49 9.49 0 012.79 6.75c0 5.27-4.28 9.55-9.54 9.55zm5.23-7.16c-.28-.14-1.66-.82-1.92-.91-.26-.1-.45-.14-.64.14-.19.29-.74.91-.91 1.09-.17.19-.34.21-.62.07-.28-.14-1.18-.44-2.25-1.4-.83-.74-1.39-1.66-1.55-1.94-.16-.28-.02-.43.12-.57.12-.12.28-.31.42-.46.14-.16.18-.26.28-.44.1-.19.05-.35-.02-.5-.07-.14-.64-1.54-.88-2.11-.23-.55-.47-.47-.64-.48h-.55c-.19 0-.5.07-.76.35s-1 1-1 2.43 1.02 2.82 1.16 3.02c.14.19 2.01 3.07 4.86 4.3.68.29 1.21.46 1.62.59.68.22 1.3.19 1.79.12.55-.08 1.66-.68 1.9-1.33.23-.65.23-1.21.16-1.33-.07-.12-.26-.19-.54-.33z" />
            </svg>
            <span>Compartir partidos</span>
          </button>
        </div>
      </div>
    );
  }



  if (selectedTournament && !selectedDivision) {
    // Tournament View with all divisions
    const tournamentDivisions = (divisionsByTournament[selectedTournament.id] || [])
      .slice()
      .sort((a, b) => {
        const ra = divisionRank(a.name);
        const rb = divisionRank(b.name);
        if (ra !== rb) return ra - rb;
        return (a.name || '').localeCompare((b.name || ''), 'es');
      });
    
    const divisionsData = tournamentDivisions.map(division => {
      const players = getDivisionPlayers(division.id, selectedTournament.id) || [];
      const activePlayers = getActiveDivisionPlayers(division.id, selectedTournament.id) || [];

      // Hide divisions with 0 registered players (e.g. playoff-only divisions)
      if (players.length === 0) return null;

      const perOpp =
        selectedTournament.id === '3c57c9af-57b8-476c-9923-54d36d4f7b8a' && division.name === 'Diamante'
          ? 2
          : 1;

      const totalPossibleMatches = activePlayers.length > 1 ? (activePlayers.length - 1) * perOpp : 0;

      // partidos jugados de ESTA división (solo entre jugadores activos)
      const playedInThisDiv = matches.filter(
        m => m.tournament_id === selectedTournament.id &&
            m.division_id === division.id &&
            m.status === 'played' &&
            !isPlayoffsMatch(m) &&
            isMatchBetweenActivePlayers(m, selectedTournament.id, division.id)
      );

      const divisionStandings = computeStandingsFromPlayedMatches(
        playedInThisDiv,
        selectedTournament.id,
        division.id
      );

      const playerRows = players.map(player => {
        const isActive = isPlayerActiveInDivision(selectedTournament.id, division.id, player.id);
        const s = isActive ? divisionStandings.find(st => st.profile_id === player.id) : undefined;

        const played = !isActive ? 0 : matches.filter(m => {
          const h = getMatchHomeId(m);
          const a = getMatchAwayId(m);
          return (
            m.tournament_id === selectedTournament.id &&
            m.division_id === division.id &&
            m.status === 'played' &&
            !isPlayoffsMatch(m) &&
            isMatchBetweenActivePlayers(m, selectedTournament.id, division.id) &&
            (h === player.id || a === player.id)
          );
        }).length;

        const scheduled = !isActive ? 0 : matches.filter(m => {
          const h = getMatchHomeId(m);
          const a = getMatchAwayId(m);
          return (
            m.division_id === division.id &&
            m.tournament_id === selectedTournament.id &&
            m.status === 'scheduled' &&
            !isPlayoffsMatch(m) &&
            isMatchBetweenActivePlayers(m, selectedTournament.id, division.id) &&
            (h === player.id || a === player.id)
          );
        }).length;

        return {
          id: player.id,
          name: player.name,
          isRetired: !isActive,
          gamesPlayed: played,
          gamesScheduled: scheduled,
          gamesNotScheduled: !isActive ? 0 : Math.max(totalPossibleMatches - played - scheduled, 0),
          pints: isActive ? (s?.pints || 0) : 0,
          points: isActive ? (s?.points || 0) : 0,
          sets_won: isActive ? (s?.sets_won || 0) : 0,
          sets_lost: isActive ? (s?.sets_lost || 0) : 0,
          games_won: isActive ? (s?.games_won || 0) : 0,
          games_lost: isActive ? (s?.games_lost || 0) : 0,
        };
      });

      const sortedForLeader = [...playerRows].sort((a, b) => {
        if (a.isRetired !== b.isRetired) return a.isRetired ? 1 : -1;

        return compareByRules(
          { profile_id: a.id, points: a.points, sets_won: a.sets_won, sets_lost: a.sets_lost, games_won: a.games_won, games_lost: a.games_lost },
          { profile_id: b.id, points: b.points, sets_won: b.sets_won, sets_lost: b.sets_lost, games_won: b.games_won, games_lost: b.games_lost },
          division.id,
          selectedTournament.id
        );
      });

      const sortedByPints = [...playerRows].sort((a, b) => b.pints - a.pints);

      const expectedMatches = (activePlayers.length * (activePlayers.length - 1) / 2) * perOpp;
      const playedForProgress = playedInThisDiv.length;
      const progressPercent = expectedMatches > 0
        ? Math.min(100, Math.round((playedForProgress / expectedMatches) * 100))
        : 0;

      return {
        division,
        profiles: divisionProfileSummary(activePlayers.map(p => p.id), playerCards),
        players: players.length,
        expectedMatches,
        progressPercent,
        gamesPlayed: matches.filter(m =>
          m.division_id === division.id &&
          m.tournament_id === selectedTournament.id &&
          m.status === 'played' &&
          !isPlayoffsMatch(m) &&
          isMatchBetweenActivePlayers(m, selectedTournament.id, division.id)
        ).length,
        totalPints: playerRows.reduce((sum, p) => sum + p.pints, 0),
        leader: sortedForLeader.length ? {
          id: sortedForLeader[0].id,
          name: sortedForLeader[0].name,
          gamesPlayed: sortedForLeader[0].gamesPlayed,
          gamesScheduled: sortedForLeader[0].gamesScheduled,
          gamesNotScheduled: sortedForLeader[0].gamesNotScheduled,
          pints: sortedForLeader[0].pints,
          points: sortedForLeader[0].points,
        } : null,
        topPintsPlayer: sortedByPints[0] || null,
        // Si quieres ver el panel “actividad” ordenado igual, deja 'sortedForLeader'; si no, usa 'playerRows'
        playerStats: sortedForLeader,
      };
    }).filter(d => d !== null);

    // ---- Sub Fase de Grupos (Placement) dentro de Edición 3 ----
    const EDICION_3_ID = '3c57c9af-57b8-476c-9923-54d36d4f7b8a';
    const isEdicion3 = selectedTournament.id === EDICION_3_ID;

    const placementMatchesAll = isEdicion3
      ? matches.filter(m => m.tournament_id === EDICION_3_ID && (m as any).phase === 'group_stage_pre')
      : [];

    const placementGroupCodes = Array.from(
      new Set(
        placementMatchesAll
          .map(m => ((m as any).group_code as string | null) || null)
          .filter(Boolean) as string[]
      )
    ).sort();

    // Si el tab actual no existe (ej. no hay Grupo A), cae al primero disponible
    const effectivePlacementGroup = placementGroupCodes.includes(placementGroup)
      ? placementGroup
      : (placementGroupCodes[0] as any) || placementGroup;

    const placementMatchesForGroup = placementMatchesAll
      .filter(m => (((m as any).group_code as string | null) || '') === effectivePlacementGroup)
      .sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.time || '').localeCompare(b.time || ''));

    const placementStandings = buildPlacementStandings(placementMatchesForGroup, matchSets);

    return (
      <div className="min-h-screen bg-gradient-to-br from-emerald-700 via-emerald-800 to-emerald-900">
        {/* 🎾 Banner de partidos en vivo */}
        <LiveMatchBanner currentProfile={currentUser} />
        <header className="bg-white shadow-lg sticky top-0 z-10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowNavMenu(v => !v)}
                  className="p-3 sm:p-2 rounded-full hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0"
                  aria-label="Abrir menú"
                  title="Menú"
                >
                  <svg className="w-7 h-7 sm:w-6 sm:h-6 text-gray-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16"/>
                  </svg>
                </button>
                <img src="/ppc-logo.png" alt="PPC Logo" className="w-auto h-10 sm:h-12 md:h-14 lg:h-16 object-contain" />
                <div className="ml-2">
                  <button
                    onClick={() => {
                      if (cameFromHistoric) {
                        setSelectedTournament(null);
                        setShowHistoricTournaments(true);
                        setCameFromHistoric(false);
                      } else {
                        setSelectedTournament(null);
                      }
                    }}
                    className="text-emerald-700 hover:text-emerald-900 font-semibold text-sm mb-0.5 flex items-center gap-1"
                  >
                    {cameFromHistoric ? '← Volver a Torneos Históricos' : '← Volver a torneos'}
                  </button>
                  <h1 className="text-2xl sm:text-3xl font-bold text-gray-800">{selectedTournament.name}</h1>
                </div>
              </div>
              
              {currentUser && (
                <div className="flex items-center gap-2 md:gap-4">
                  <button
                    type="button"
                    onClick={goToMyPlayerProfile}
                    className="min-w-0 max-w-[58vw] md:max-w-none text-right hover:opacity-80 transition hidden sm:block"
                  >
                    <p className="truncate font-semibold text-gray-800">{uiName(currentUser.name)}</p>
                    <p className="truncate text-sm text-gray-600">
                      {currentUserLatestTournamentName}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={goToMyPlayerProfile}
                    className="rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 shrink-0"
                    aria-label="Ir a mi perfil de jugador"
                    title="Ir a mi perfil de jugador"
                  >
                    <img
                      src={avatarSrc(currentUser)}
                      onError={(e) => { (e.currentTarget as HTMLImageElement).src = '/default-avatar.png'; }}
                      alt="Profile"
                      className="h-10 w-10 rounded-full object-cover ring-1 ring-gray-200 hover:opacity-90 transition"
                    />
                  </button>
                </div>
              )}

            </div>
          </div>
        </header>
        {renderNavMenu()}

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* Tournament tabs */}
        <div className="bg-white rounded-xl shadow-lg p-3 mb-6">
          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              onClick={() => setTournamentTab('overview')}
              className={
                `px-4 py-2 rounded-lg text-sm font-semibold border transition ` +
                (tournamentTab === 'overview'
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50')
              }
            >
              Overview
            </button>

            <button
              type="button"
              onClick={() => setTournamentTab('playoffs')}
              className={
                `px-4 py-2 rounded-lg text-sm font-semibold border transition ` +
                (tournamentTab === 'playoffs'
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50')
              }
            >
              Playoffs
            </button>
          </div>
        </div>
        

        {/* Switch de vistas (solo Edición 3 y solo si existe Sub Fase) */}
        {isEdicion3 && placementMatchesAll.length > 0 && (
          <div className="bg-white/90 backdrop-blur rounded-xl shadow-lg p-3 mb-6">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setE3View('main')}
                className={
                  `px-4 py-2 rounded-lg text-sm font-semibold border transition ` +
                  (e3View === 'main'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50')
                }
              >
                Liga principal
              </button>

              <button
                type="button"
                onClick={() => setE3View('groups')}
                className={
                  `px-4 py-2 rounded-lg text-sm font-semibold border transition ` +
                  (e3View === 'groups'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50')
                }
              >
                Sub Fase de Grupos
              </button>
            </div>
          </div>
        )}

          {(!isEdicion3 || e3View === 'main') && (
            <>
              {tournamentTab === 'overview' && (
                <>
                  {/* Resumen del Torneo */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-8">
                    <div className="bg-white rounded-xl shadow-lg p-6">
                      <h3 className="text-2xl font-bold text-gray-800 mb-6">Resumen del Torneo</h3>
                      <div className="grid grid-cols-2 gap-6">
                        <div className="text-center p-4 bg-gray-50 rounded-lg">
                          <div className="text-3xl font-bold font-display text-emerald-700">
                            {divisionsData.reduce((sum, d) => sum + d.players, 0)}
                          </div>
                          <div className="text-sm text-gray-600">Total Jugadores</div>
                        </div>
                        <div className="text-center p-4 bg-gray-50 rounded-lg">
                          <div className="text-3xl font-bold font-display text-emerald-700">
                            {divisionsData.reduce((sum, d) => sum + d.gamesPlayed, 0)}
                          </div>
                          <div className="text-sm text-gray-600">Partidos Jugados</div>
                        </div>
                        <div className="text-center p-4 bg-gray-50 rounded-lg">
                          <div className="text-3xl font-bold font-display text-emerald-700">
                            {divisionsData.reduce((sum, d) => sum + d.totalPints, 0)}
                          </div>
                          <div className="text-sm text-gray-600">Total Pintas Consumidas</div>
                        </div>
                        <div className="text-center p-4 bg-gray-50 rounded-lg">
                          <div className="text-3xl font-bold font-display text-emerald-700">{divisionsData.length}</div>
                          <div className="text-sm text-gray-600">Divisiones</div>
                        </div>
                      </div>
                    </div>

                    <div className="bg-white rounded-xl shadow-lg p-6">
                      <h3 className="text-2xl font-bold text-gray-800 mb-6">Líderes por División</h3>
                      <div className="space-y-4">
                        {divisionsData.map(d => (
                          <div
                            key={d.division.id}
                            className="border rounded-lg p-3 cursor-pointer hover:bg-gray-50 hover:shadow-md transition-all"
                            onClick={() => setSelectedDivision(d.division)}
                          >
                            <div className="flex justify-between">
                              <span className="font-medium text-gray-800">
                                {d.division.name}
                                <span className="ml-2 text-sm text-purple-700">
                                  ({Number(d.totalPints || 0)} 🍺)
                                </span>
                              </span>
                              <span className="text-sm text-gray-600">
                                {d.leader ? uiName(d.leader.name) : 'N/A'}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Division Cards */}
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 mb-12">
                    {divisionsData.map(({ division, players, gamesPlayed, expectedMatches, progressPercent, profiles: divProfileStats, totalPints, leader, topPintsPlayer }) => (
                      <div
                        key={division.id}
                        className="bg-white rounded-xl shadow-lg overflow-hidden cursor-pointer hover:shadow-xl transition duration-300"
                        onClick={() => setSelectedDivision(division)}
                      >
                        <div className="p-6">
                          <h3 className="text-2xl font-bold text-gray-800 mb-4">{division.name}</h3>
                          <p className="text-gray-600 mb-4 lg:min-h-[9rem] xl:min-h-[6rem]">{getDivisionHighlights(division.name, selectedTournament.name)}</p>

                          <div className="grid grid-cols-2 gap-4 mb-4">
                            <div className="text-center p-3 bg-gray-50 rounded-lg">
                              <div className="text-2xl font-bold font-display text-emerald-700">{players}</div>
                              <div className="text-sm text-gray-600">Jugadores</div>
                            </div>
                            <div className="text-center p-3 bg-gray-50 rounded-lg">
                              <div className="text-2xl font-bold font-display text-emerald-700">{gamesPlayed}</div>
                              <div className="text-sm text-gray-600">Partidos</div>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-4 mb-4">
                            <div className="text-center p-3 bg-gray-50 rounded-lg">
                              <div className="text-2xl font-bold font-display text-emerald-700">{totalPints}</div>
                              <div className="text-sm text-gray-600">Total de Pintas</div>
                            </div>
                            <div className="text-center p-3 bg-gray-50 rounded-lg">
                              <div className="text-2xl font-bold font-display text-emerald-700">
                                {topPintsPlayer ? Number(topPintsPlayer.pints) : 0}
                              </div>
                              <div className="text-sm text-gray-600">Pintas Máximas</div>
                            </div>
                          </div>

                          {/* Avance de partidos de la división */}
                          <div className="mb-4">
                            <div className="flex items-center justify-between text-xs text-gray-600 mb-1">
                              <span>Avance de partidos</span>
                              <span className="font-semibold text-gray-800">
                                {gamesPlayed}/{expectedMatches} · {progressPercent}%
                              </span>
                            </div>
                            <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                                style={{ width: `${progressPercent}%` }}
                              />
                            </div>
                          </div>

                          {/* Fichas de jugador completas (desde el 50% de los campos) */}
                          {divProfileStats.total > 0 && (
                            <div className="mb-4">
                              <div className="flex items-center justify-between text-xs text-gray-600 mb-1" title="Cuenta como completa desde el 50% de los campos">
                                <span>Fichas completas</span>
                                <span className="font-semibold text-gray-800">
                                  {divProfileStats.complete}/{divProfileStats.total} · {divProfileStats.percent}%
                                </span>
                              </div>
                              <div className="h-2 rounded-full bg-gray-100 overflow-hidden" role="progressbar" aria-valuenow={divProfileStats.percent} aria-valuemin={0} aria-valuemax={100} aria-label="Fichas completas">
                                <div className="h-full rounded-full bg-blue-500 transition-all duration-500" style={{ width: `${divProfileStats.percent}%` }} />
                              </div>
                            </div>
                          )}

                          {(() => {
                            const captain = division.captain_profile_id
                              ? profiles.find(p => p.id === division.captain_profile_id)
                              : null;
                            return captain ? (
                              <div className="bg-emerald-50 p-3 rounded-lg mb-4">
                                <div className="text-sm text-emerald-800">Capitán</div>
                                <div className="font-semibold text-emerald-900">{uiName(captain.name)}</div>
                              </div>
                            ) : null;
                          })()}

                          {leader && (
                            <div className="bg-yellow-50 p-3 rounded-lg mb-4">
                              <div className="text-sm text-yellow-800">Líder Actual</div>
                              <div className="font-semibold text-yellow-900">{leader.name}</div>
                              <div className="text-sm text-yellow-700">{leader.points} puntos</div>
                            </div>
                          )}

                          {topPintsPlayer && (
                            <div className="bg-blue-50 p-3 rounded-lg mb-4">
                              <div className="text-sm text-blue-800">Jugador con Más Pintas</div>
                              <div className="font-semibold text-blue-900">{uiName(topPintsPlayer.name)}</div>
                              <div className="text-sm text-blue-700">{Number(topPintsPlayer.pints)} pintas</div>
                            </div>
                          )}

                          {/* Match Status Table */}
                          <div className="border rounded-lg overflow-hidden">
                            <div className="bg-gray-50 px-4 py-2 font-semibold">Partidos</div>
                            <table className="w-full">
                              <thead className="bg-gray-50">
                                <tr>
                                  <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Jugador</th>
                                  <th className="px-4 py-2 text-center text-xs font-medium text-gray-500 uppercase">GP</th>
                                  <th className="px-4 py-2 text-center text-xs font-medium text-gray-500 uppercase">GS</th>
                                  <th className="px-4 py-2 text-center text-xs font-medium text-gray-500 uppercase">GN</th>
                                  <th className="px-4 py-2 text-center text-xs font-medium text-gray-500 uppercase">%Av</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-gray-200">
                                {divisionsData
                                  .find(d => d.division.id === division.id)
                                  ?.playerStats
                                  .slice()
                                  .sort((a, b) => {
                                    const totalA = (a.gamesPlayed ?? 0) + (a.gamesScheduled ?? 0) + (a.gamesNotScheduled ?? 0);
                                    const totalB = (b.gamesPlayed ?? 0) + (b.gamesScheduled ?? 0) + (b.gamesNotScheduled ?? 0);
                                    const pctA = totalA > 0 ? ((a.gamesPlayed + a.gamesScheduled) / totalA) * 100 : 0;
                                    const pctB = totalB > 0 ? ((b.gamesPlayed + b.gamesScheduled) / totalB) * 100 : 0;
                                    return pctB - pctA;
                                  })
                                  .map(stats => (
                                    <tr key={stats.id} className="text-[13px]">
                                      <td className="px-2 py-2 text-sm text-gray-900">
                                        <div className="flex flex-col leading-tight">
                                          <span className="text-sm">{uiName(stats.name)}</span>

                                          <span className="text-xs text-gray-500 h-[14px] flex items-center">
                                            {stats.isRetired ? (
                                              <span className="bg-gray-200 text-gray-600 px-1 py-[1px] rounded">Ret</span>
                                            ) : (
                                              <span className="opacity-0">Ret</span>
                                            )}
                                          </span>
                                        </div>
                                      </td>
                                      <td className="px-4 py-2 text-center">{stats.gamesPlayed}</td>
                                      <td className="px-4 py-2 text-center">{stats.gamesScheduled}</td>
                                      <td className="px-4 py-2 text-center">{stats.gamesNotScheduled}</td>
                                      <td className="px-4 py-2 text-center">
                                        {(() => {
                                          const total =
                                            stats.gamesPlayed + stats.gamesScheduled + stats.gamesNotScheduled;

                                          if (total === 0) return 'NA';

                                          return `${(((stats.gamesPlayed + stats.gamesScheduled) / total) * 100).toFixed(0)}%`;
                                        })()}
                                      </td>
                                    </tr>
                                  ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </>
          )}

          {tournamentTab === 'playoffs' && (() => {
            const tId = selectedTournament.id;

            const divisionRank = (name?: string | null) => {
              const n = (name || '').trim().toLowerCase();
              if (n === 'oro') return 1;
              if (n === 'plata') return 2;
              if (n === 'bronce') return 3;
              if (n === 'cobre') return 4;
              if (n === 'hierro') return 5;
              if (n === 'diamante') return 6;
              return 99;
            };

            const tournamentDivisions = (divisionsByTournament[tId] || [])
              .slice()
              .sort((a, b) => {
                const ra = divisionRank(a.name);
                const rb = divisionRank(b.name);
                if (ra !== rb) return ra - rb;
                return (a.name || '').localeCompare((b.name || ''), 'es');
              });

            const filteredDivisions =
              playoffsDivisionFilter === 'all'
                ? tournamentDivisions
                : tournamentDivisions.filter(d => d.id === playoffsDivisionFilter);

            const totalPlayoffs = getPlayoffsMatchesForTournament(tId);

            return (
              <div className="space-y-6">
                <div className="bg-white rounded-xl shadow-lg p-6">
                  <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                    <div>
                      <h3 className="text-2xl font-bold text-gray-800">Playoffs</h3>
                      <p className="text-gray-600">
                        Semifinales + Final por división (cuadro principal) y repechajes como lista.
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <label className="text-sm font-semibold text-gray-700">División:</label>
                      <select
                        value={playoffsDivisionFilter}
                        onChange={(e) => setPlayoffsDivisionFilter(e.target.value)}
                        className="border border-gray-300 rounded-lg px-3 py-2 text-sm"
                      >
                        <option value="all">Todas</option>
                        {tournamentDivisions.map(d => (
                          <option key={d.id} value={d.id}>{d.name}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {totalPlayoffs.length === 0 ? (
                  <div className="bg-white rounded-xl shadow-lg p-10 text-center text-gray-600">
                    Aún no hay partidos cargados para playoffs en este torneo.
                    <div className="mt-2 text-sm text-gray-500">
                      Cuando los subas, usa <span className="font-mono">phase='finals_main'</span> para cuadro principal y <span className="font-mono">phase='finals_repechage'</span> para repechaje.
                    </div>
                  </div>
                ) : (
                  <div className="space-y-8">
                    {filteredDivisions.map(div => {
                      const main = buildMainPlayoffsBlock(tId, div.id);
                      const rep = buildRepechageMatches(tId, div.id);

                      const hasAnything = Boolean(main.sf1 || main.sf2 || main.final || rep.length);
                      if (!hasAnything) return null;

                      const isGold = (div.name || '').toLowerCase() === 'oro';
                      const champ = main.championId ? getAnyPlayerById(main.championId) : null;

                      const cardRing = isGold ? 'ring-2 ring-yellow-300' : 'ring-1 ring-gray-200';

                      const MatchCard = ({ m, title }: { m?: Match; title: string }) => {
                        if (!m) {
                          return (
                            <div className="border border-dashed rounded-xl p-4 bg-gray-50 text-gray-500">
                              <div className="text-xs font-semibold uppercase tracking-wider mb-1">{title}</div>
                              <div className="text-sm">No definido</div>
                            </div>
                          );
                        }

                        const homeId = m.home_player_id ?? (m as any).home_historic_player_id ?? null;
                        const awayId = m.away_player_id ?? (m as any).away_historic_player_id ?? null;

                        // Hide card if no players assigned yet
                        if (!homeId && !awayId) {
                          return (
                            <div className="border border-dashed rounded-xl p-4 bg-gray-50 text-gray-500">
                              <div className="text-xs font-semibold uppercase tracking-wider mb-1">{title}</div>
                              <div className="text-sm italic">Esperando semifinales</div>
                            </div>
                          );
                        }

                        const p1 = getAnyPlayerById(homeId);
                        const p2 = getAnyPlayerById(awayId);

                        const wId = winnerIdFromMatch(m);
                        const p1IsWinner = !!wId && wId === m.home_player_id;
                        const p2IsWinner = !!wId && wId === m.away_player_id;

                        const score = scoreLineForMatch(m);

                        // Show date instead of status
                        const matchDateText = m.date
                          ? formatDateLocal(m.date)
                          : '';
                        const statusDisplay = matchDateText || 'Pendiente';

                        const rowClass = (isWinner: boolean) =>
                          `flex items-center justify-between gap-3 rounded-lg px-3 py-2 ` +
                          (isWinner
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-50 text-slate-700');

                        return (
                          <div className="border rounded-xl p-4 bg-white">
                            <div className="text-xs font-semibold uppercase tracking-wider text-gray-500 mb-2">
                              {title}
                            </div>

                            <div className="space-y-1">
                              <div className={rowClass(p1IsWinner)}>
                                <div className={`text-sm truncate ${p1IsWinner ? 'font-bold' : 'font-medium'}`}>
                                  {p1 ? uiName(p1.name) : <span className="italic text-slate-500">Por definir</span>}
                                </div>
                              </div>

                              <div className={rowClass(p2IsWinner)}>
                                <div className={`text-sm truncate ${p2IsWinner ? 'font-bold' : 'font-medium'}`}>
                                  {p2 ? uiName(p2.name) : <span className="italic text-slate-500">Por definir</span>}
                                </div>
                              </div>
                            </div>

                            <div className="mt-2 flex items-center justify-between">
                              <div className="text-xs text-gray-500">{statusDisplay}</div>
                              {m.status === 'played' && score && (
                                <div className="text-sm font-semibold text-slate-700 tracking-wide">{score}</div>
                              )}
                            </div>
                          </div>
                        );
                      };


                      return (
                        <div key={div.id} className={`bg-white rounded-xl shadow-lg p-6 ${cardRing}`}>
                          <div className="flex items-center justify-between mb-4">
                            <h4 className="text-xl font-bold text-gray-800">{div.name}</h4>
                            {isGold && (
                              <span className="text-xs font-semibold px-2 py-1 rounded-full bg-yellow-100 text-yellow-800">
                                División principal
                              </span>
                            )}
                          </div>

                          {/* Main bracket */}
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
                            <div className="space-y-4">
                              <MatchCard m={main.sf1} title="Semifinal 1" />
                              <MatchCard m={main.sf2} title="Semifinal 2" />
                            </div>

                            <div className="flex">
                              <div className="w-full self-center">
                                <MatchCard m={main.final} title="Final" />
                              </div>
                            </div>

                            <div className={`rounded-xl p-5 bg-white border ${isGold ? 'ring-2 ring-yellow-300' : 'ring-1 ring-emerald-100'}`}>
                              <div className="text-xs font-semibold uppercase tracking-wider text-gray-500 mb-2">Ganador</div>
                              {champ ? (
                                <div className="flex flex-col items-center text-center gap-3">
                                  <div className="text-2xl">🏆</div>

                                  <img
                                    src={champ.avatar_url || '/default-avatar.png'}
                                    onError={(e) => { (e.currentTarget as HTMLImageElement).src = '/default-avatar.png'; }}
                                    alt="Winner"
                                    className={`rounded-full object-cover ${isGold ? 'w-24 h-24' : 'w-20 h-20'} ring-2 ${isGold ? 'ring-yellow-300' : 'ring-emerald-200'}`}
                                  />

                                  <div className={`font-extrabold text-gray-900 ${isGold ? 'text-lg' : 'text-base'} truncate max-w-[220px]`}>
                                    {uiName(champ.name)}
                                  </div>

                                  <div className="text-xs text-gray-600">
                                    Campeón
                                  </div>
                                </div>
                              ) : (
                                <div className="text-gray-500">Sin definir</div>
                              )}
                            </div>
                          </div>

                          {/* Repechage */}
                          {rep.length > 0 && (
                            <div className="mt-6">
                              <div className="text-sm font-semibold text-gray-800 mb-2">Repechaje</div>
                              <div className="space-y-3">
                                {rep.map(m => {
                                  const p1 = getAnyPlayerById(m.home_player_id);
                                  const p2 = getAnyPlayerById(m.away_player_id);
                                  return (
                                    <div key={m.id} className="border rounded-xl p-4 bg-white">
                                      {/* Jugadores */}
                                      <div className="flex items-center gap-1.5 flex-wrap mb-1.5">
                                        <span className="font-semibold text-gray-800 text-sm">{uiName(p1?.name)}</span>
                                        <span className="text-gray-500 text-xs">vs</span>
                                        <span className="font-semibold text-gray-800 text-sm">{uiName(p2?.name)}</span>
                                      </div>
                                      {/* Resultado + fecha */}
                                      <div className="flex items-center justify-between gap-2">
                                        <div className="text-xs text-gray-500">
                                          {m.date ? formatDateLocal(m.date) : '—'}{m.time ? ` · ${m.time.slice(0,5)}` : ''}
                                        </div>
                                        {m.status === 'played' ? (
                                          <div className="text-sm font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                                            {scoreLineForMatch(m)}
                                          </div>
                                        ) : (
                                          <span className="text-xs text-gray-500">Pendiente</span>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="bg-white rounded-xl shadow-lg p-6">
                  <div className="flex justify-between items-center mb-6">
                    <h3 className="text-2xl font-bold text-gray-800">Partidos de Playoff</h3>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead className="bg-gray-50">
                        <tr>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Fecha</th>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Jugadores</th>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">División</th>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Tipo</th>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Acciones</th>
                        </tr>
                      </thead>
                      <tbody className="bg-white divide-y divide-gray-200">
                        {matches
                          .filter(match =>
                            match.tournament_id === selectedTournament.id &&
                            isPlayoffsMatch(match) &&
                            (match.home_player_id || match.away_player_id)
                          )
                          .sort((a, b) => {
                            const roundDiff = playoffRoundRank(a) - playoffRoundRank(b);
                            if (roundDiff !== 0) return roundDiff;

                            const dateDiff = parseYMDLocal(a.date).getTime() - parseYMDLocal(b.date).getTime();
                            if (dateDiff !== 0) return dateDiff;

                            return (a.bracket_position ?? 99) - (b.bracket_position ?? 99);
                          })
                          .map(match => {
                            const homeId = getMatchHomeId(match);
                            const awayId = getMatchAwayId(match);

                            const player1 = getAnyPlayerById(homeId);
                            const player2 = getAnyPlayerById(awayId);

                            const division = divisions.find(d => d.id === match.division_id)?.name || '';

                            const canEditResult =
                              currentUser?.id === match.home_player_id ||
                              currentUser?.id === match.away_player_id ||
                              (currentUser as any)?.role === 'admin';

                            return (
                              <tr key={match.id} className="hover:bg-gray-50">
                                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                  {match.date ? formatDateLocal(match.date) : '—'}
                                </td>

                                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                  {uiName(player1?.name)} vs {uiName(player2?.name)}
                                </td>

                                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                  {division}
                                </td>

                                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                  {playoffTypeLabel(match)}
                                </td>

                                <td className="px-6 py-4 whitespace-nowrap text-sm align-middle">
                                  <div className="space-x-3">
                                    {canEditSchedule(match) && (
                                      <button
                                        onClick={() => openEditSchedule(match)}
                                        className="text-blue-600 hover:text-blue-800 underline"
                                      >
                                        Edit
                                      </button>
                                    )}

                                    {canEditResult && (
                                      <button
                                        onClick={() => openEditResult(match)}
                                        className="text-emerald-700 hover:text-emerald-900 underline"
                                      >
                                        {match.status === 'played' ? 'Editar Resultado' : 'Agregar Resultado'}
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            );
          })()}


          {/* Sub Fase de Grupos (Placement) – solo Edición 3 */}
          {isEdicion3 && placementMatchesAll.length > 0 && e3View === 'groups' && (
            <div className="bg-white rounded-xl shadow-lg p-6 mb-8">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
                <div>
                  <h3 className="text-2xl font-bold text-gray-800">Sub Fase de Grupos</h3>
                  <p className="text-sm text-gray-600">
                    Fase previa dentro de {selectedTournament.name}
                  </p>
                </div>

                {/* Tabs grupos */}
                <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:gap-2">
                  {placementGroupCodes.map(code => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setPlacementGroup(code as any)}
                      className={
                        `w-full sm:w-auto px-4 py-2 rounded-lg text-sm font-semibold border transition ` +
                        (effectivePlacementGroup === code
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50')
                      }
                    >
                      Grupo {code}
                    </button>
                  ))}
                </div>
              </div>

            {/* Standings del grupo */}
            <div className="overflow-x-auto mb-6">
              <table className="w-full">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Player</th>
                    <th className="px-3 py-3 text-right text-xs font-medium text-gray-500 uppercase">Pts</th>
                    <th className="px-3 py-3 text-right text-xs font-medium text-gray-500 uppercase">P</th>
                    <th className="px-3 py-3 text-right text-xs font-medium text-gray-500 uppercase">W</th>
                    <th className="px-3 py-3 text-right text-xs font-medium text-gray-500 uppercase">L</th>
                    <th className="px-3 py-3 text-right text-xs font-medium text-gray-500 uppercase">SW</th>
                    <th className="px-3 py-3 text-right text-xs font-medium text-gray-500 uppercase">SL</th>
                    <th className="px-3 py-3 text-right text-xs font-medium text-gray-500 uppercase">SD</th>
                  </tr>
                </thead>

                <tbody className="bg-white divide-y divide-gray-200">
                  {placementStandings.map((r, idx) => (
                    <tr key={r.playerId} className={idx === 0 ? 'bg-emerald-50' : 'hover:bg-gray-50'}>
                      <td className="px-4 py-3 text-sm text-gray-900 font-medium">{r.name}</td>
                      <td className="px-3 py-3 text-sm text-gray-900 text-right font-semibold">{r.Pts}</td>
                      <td className="px-3 py-3 text-sm text-gray-900 text-right">{r.P}</td>
                      <td className="px-3 py-3 text-sm text-gray-900 text-right">{r.W}</td>
                      <td className="px-3 py-3 text-sm text-gray-900 text-right">{r.L}</td>
                      <td className="px-3 py-3 text-sm text-gray-900 text-right">{r.SW}</td>
                      <td className="px-3 py-3 text-sm text-gray-900 text-right">{r.SL}</td>
                      <td className="px-3 py-3 text-sm text-gray-900 text-right font-semibold">{r.SD}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>


              {/* Tabla de partidos del grupo */}
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Fecha</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Jugadores</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Resultado</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-gray-200">
                    {placementMatchesForGroup.map(match => {
                      const homeId = getMatchHomeId(match);
                      const awayId = getMatchAwayId(match);

                      const p1 = getAnyPlayerById(homeId);
                      const p2 = getAnyPlayerById(awayId);

                      const loc = [
                        locations.find(l => l.id === match.location_id)?.name,
                        match.location_details
                      ].filter(Boolean).join(' - ') || 'TBD';

                      const result = match.status === 'played'
                        ? scoreLine(match)
                        : '—';

                      return (
                        <tr key={match.id} className="hover:bg-gray-50">
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                            {match.date ? formatDateLocal(match.date) : '—'}
                            {match.time ? ` ${match.time.slice(0, 5)}` : ''}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                            {uiName(p1?.name)} vs {uiName(p2?.name)}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm font-semibold text-gray-900">
                            {result}
                          </td>

                          <td className="px-6 py-4 whitespace-nowrap text-sm align-middle">
                            {match.status === 'played' ? (
                              (currentUser?.id === match.home_player_id ||
                                currentUser?.id === match.away_player_id ||
                                (currentUser as any)?.role === 'admin') && (
                                <button
                                  onClick={() => openEditResult(match)}
                                  className="text-blue-600 hover:text-blue-800 underline"
                                >
                                  Editar Resultado
                                </button>
                              )
                            ) : (
                              canEditSchedule(match) && (
                                <button
                                  onClick={() => openEditSchedule(match)}
                                  className="text-blue-600 hover:text-blue-800 underline"
                                >
                                  Editar Horario
                                </button>
                              )
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}


          {/* Upcoming Matches Section */}
          <div className="bg-white rounded-xl shadow-lg p-6 mt-12 mb-8">
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-2xl font-bold text-gray-800">Partidos Programados - {selectedTournament.name}</h3>
              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  onClick={copyTableToClipboard}
                  className="grid place-items-center w-11 h-11 rounded-xl bg-gray-600 text-white hover:bg-emerald-700 active:scale-[.98] transition"
                  aria-label="Copiar"
                  title="Copiar"
                >
                  <img src="/copy.svg" alt="" className="w-6 h-6" />
                </button>
                {/* WhatsApp (icono solo) */}
                <button
                  type="button"
                  onClick={shareAllScheduledMatches}
                  className="grid place-items-center w-11 h-11 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 active:scale-[.98] transition"
                  aria-label="Compartir por WhatsApp"
                  title="Compartir por WhatsApp"
                >
                  {/* Logo WhatsApp */}
                  <img src="/whatsapp.svg" alt="" className="w-6 h-6" /> 
                </button>
              </div>
            </div>
            
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Fecha</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Jugadores</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Hora</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">División</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Ubicación</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Acciones</th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {matches
                    .filter(match => 
                      match.tournament_id === selectedTournament.id && 
                      match.status === 'scheduled' &&
                      match.home_player_id && match.away_player_id &&
                      isTodayOrFuture(match.date)
                    )
                    .sort((a, b) => parseYMDLocal(a.date).getTime() - parseYMDLocal(b.date).getTime())
                    .map(match => {
                      const player1 = profiles.find(p => p.id === match.home_player_id);
                      const player2 = profiles.find(p => p.id === match.away_player_id);
                      const division = divisions.find(d => d.id === match.division_id)?.name || '';
                      const location = locations.find(l => l.id === match.location_id)?.name || '';
                      
                      return (
                        <tr key={match.id} className="hover:bg-gray-50">
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                            {formatDateLocal(match.date)}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">{uiName(player1?.name)} vs {uiName(player2?.name)}</td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">{match.time && match.time.slice(0, 5)}</td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">{division}</td>
                          {/* Location */}
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900 align-middle">
                            {
                              [
                                locations.find(l => l.id === match.location_id)?.name,
                                match.location_details
                              ].filter(Boolean).join(' - ') || 'TBD'
                            }
                          </td>

                          {/* Actions */}
                          <td className="px-6 py-4 whitespace-nowrap text-sm align-middle">
                            <div className="flex flex-col gap-1">
                              {canEditSchedule(match) && (
                                <div className="flex gap-3">
                                  <button onClick={() => openEditSchedule(match)}
                                    className="text-blue-600 hover:text-blue-800 underline">
                                    Editar
                                  </button>
                                  <button onClick={() => handleDeleteScheduledMatch(match)}
                                    className="text-red-600 hover:text-red-800 underline">
                                    Borrar
                                  </button>
                                </div>
                              )}
                              {/* 🎾 Iniciar marcador en vivo */}
                              {(match.status === 'pending' || match.status === 'scheduled') &&
                                isEditor(currentUser?.id, match.home_player_id, match.away_player_id, currentUser?.role, []) && (
                                <button
                                  onClick={() => { window.location.hash = `live/match/${match.id}`; }}
                                  className="text-sm font-semibold text-emerald-600 hover:text-emerald-800 underline"
                                >
                                  🎾 Iniciar en vivo
                                </button>
                              )}
                              {currentUser && (
                                currentUser.role === 'admin' ||
                                currentUser.id === match.home_player_id ||
                                currentUser.id === match.away_player_id
                              ) && (
                                <AddToCalendarButton match={match} />
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Photo Gallery */}
          <div className="bg-white rounded-xl shadow-lg p-6">
            <h3 className="text-2xl font-bold text-gray-800 mb-6">Momentos del Torneo</h3>
            <p className="text-gray-600 text-center">Aún no hay fotos disponibles. ¡Empieza a cargar partidos para crear momentos!</p>
          </div>

          {/* Find Tennis Courts */}
          {/* Instagram footer */}
          <div className="mt-4 text-center text-sm text-emerald-50">
            <span className="mr-2">Para más información, visita:</span>
            <a
              href="https://instagram.com/pintapostchampionship"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 font-medium text-white underline underline-offset-2 hover:text-emerald-100"
            >
              {/* icono simple cámara/instagram */}
              <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M7 2h10a5 5 0 015 5v10a5 5 0 01-5 5H7a5 5 0 01-5-5V7a5 5 0 015-5zm0 2a3 3 0 00-3 3v10a3 3 0 003 3h10a3 3 0 003-3V7a3 3 0 00-3-3H7zm5 3a5 5 0 110 10 5 5 0 010-10zm0 2.5a2.5 2.5 0 100 5 2.5 2.5 0 000-5zM17.5 6a1 1 0 110 2 1 1 0 010-2z"/>
              </svg>
              <span className="align-middle">@pintapostchampionship</span>
            </a>
          </div>
          {socialEvents.length > 0 && (
            <div className="mt-6 mx-auto max-w-2xl">
              <div className="rounded-lg border bg-white p-4 shadow-sm">
                <div className="flex items-center gap-3">
                  <span className="text-2xl">📣</span>
                  <div>
                    <div className="font-semibold text-gray-900">
                      Próximo evento: {socialEvents[0].title}
                    </div>
                    <div className="text-sm text-gray-700">
                      {tituloFechaEs(socialEvents[0].date)}
                      {socialEvents[0].time ? ` · ${socialEvents[0].time}` : ''} 
                      {socialEvents[0].venue ? ` · ${socialEvents[0].venue}` : ''}
                    </div>
                  </div>
                </div>
                <div className="mt-3 flex items-center gap-3">
                  {socialEvents[0].rsvp_url && (
                    <a
                      href={socialEvents[0].rsvp_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center px-3 py-1.5 rounded bg-emerald-600 text-white text-sm hover:bg-emerald-700"
                    >
                      Confirmar asistencia
                    </a>
                  )}
                  {socialEvents[0].image_url && (
                    <img src={socialEvents[0].image_url} alt="Evento" className="h-12 w-auto rounded" />
                  )}
                </div>
              </div>
            </div>
          )}


        </div>
        {renderNotifs()}
      </div>
    );
  }

  // Knockout tournament view (sin divisiones)
  if (
    selectedTournament &&
    (selectedTournament as any).format === 'knockout' &&
    !selectedDivision
  ) {
    const tournamentMatches = matches.filter(
      m => m.tournament_id === selectedTournament.id
    );

    return (
      <BracketView
        tournament={selectedTournament}
        matches={tournamentMatches}
        profiles={profiles}
        historicPlayers={historicPlayers}
        matchSets={matchSets}
        currentUser={currentUser}
        onBack={() => {
          setSelectedTournament(null);
          setSelectedDivision(null);
          setSelectedPlayer(null);
        }}
        onEditSchedule={openEditSchedule}
        onEditResult={openEditResult}
        canEditSchedule={canEditSchedule}
        onStartLive={(matchId) => {
          window.location.hash = `live/match/${matchId}`;
          setLiveMatchId(matchId);
        }}
      />
    );
  }


  // Division View
  if (selectedTournament && selectedDivision) {
    const players = getDivisionPlayers(selectedDivision.id, selectedTournament.id) || [];
    const activePlayers = getActiveDivisionPlayers(selectedDivision.id, selectedTournament.id) || [];
    const divisionAvailabilityMap = getPlayerAvailabilityMap(availabilitySlots);

    const PENDING_ID = '__PENDING_OPPONENT__';

  // Para calibraciones, detectar si el torneo es de calibración
  const isCalibrationTournament = isCalibrationTournamentByName(selectedTournament.name);

  // En calibraciones cross-division: jugadores de todos los torneos activos de liga (excluye knockout/cup)
  const crossDivisionPlayers = (() => {
    if (!isCalibrationTournament || !crossDivisionMode) return [];

    // Torneos activos de liga (no knockout, no el propio torneo de calibración)
    const activeLeagueTournaments = tournaments.filter(t =>
      t.status === 'active' &&
      t.format === 'league' &&
      t.id !== selectedTournament.id &&
      !isCalibrationTournamentByName(t.name)
    );

    const unique = new Map<string, Profile>();

    // Jugadores de la otra división del mismo torneo de calibración
    const otherCalibDivisions = divisions.filter(d =>
      d.tournament_id === selectedTournament.id && d.id !== selectedDivision.id
    );
    otherCalibDivisions.forEach(div => {
      getDivisionPlayers(div.id, selectedTournament.id).forEach(p => unique.set(p.id, p));
    });

    // Jugadores de torneos activos de liga (PPC 5, WPPC 2, etc.)
    activeLeagueTournaments.forEach(t => {
      const tDivisions = divisions.filter(d => d.tournament_id === t.id);
      tDivisions.forEach(div => {
        getDivisionPlayers(div.id, t.id).forEach(p => unique.set(p.id, p));
      });
    });

    // Excluir los que ya están en la división actual
    activePlayers.forEach(p => unique.delete(p.id));

    return Array.from(unique.values());
  })();

  // Pool de jugadores para P2 según modo
  const p2Pool = (crossDivisionMode && isCalibrationTournament) || friendlyMode
    ? [...activePlayers, ...crossDivisionPlayers]
    : activePlayers;

  // Filtrar por búsqueda si hay texto
  const filteredP2Pool = crossDivisionSearch.trim().length > 0
    ? p2Pool.filter(p => (p.name || '').toLowerCase().includes(crossDivisionSearch.trim().toLowerCase()))
    : p2Pool;

  // En calibraciones no limitamos partidos entre mismos jugadores (pueden jugar varias veces)
  const eligibleP2Options =
    !newMatch.player1
      ? filteredP2Pool
      : isCalibrationTournament
        ? filteredP2Pool.filter(p => p.id !== newMatch.player1)
        : activePlayers.filter(p =>
          p.id !== newMatch.player1 &&
          !hasAnyMatchBetween(
            selectedTournament.id,
            selectedDivision.id,
            newMatch.player1,
            p.id,
            ['scheduled','played']
          )
        );

  // Si primero eliges Jugador 2, hacemos lo mismo del otro lado:
  const eligibleP1Options =
    !newMatch.player2
      ? activePlayers
      : isCalibrationTournament
        ? activePlayers.filter(p => p.id !== newMatch.player2)
        : activePlayers.filter(p =>
          p.id !== newMatch.player2 &&
          !hasAnyMatchBetween(
            selectedTournament.id,
            selectedDivision.id,
            newMatch.player2,
            p.id,
            ['scheduled','played']
          )
        );


    // Stats solo de quienes tienen partidos (como antes)
    
    const playedMatchesThisDivision = matches.filter(
      m =>
        m.tournament_id === selectedTournament.id &&
        m.division_id === selectedDivision.id &&
        m.status === 'played' &&
        m.match_type !== 'friendly' &&
        !isPlayoffsMatch(m) &&
        (isCalibrationTournament
          // Calibrations: count match if at least ONE player is active in division
          ? (isPlayerActiveInDivision(selectedTournament.id, selectedDivision.id, getMatchHomeId(m) || '') ||
             isPlayerActiveInDivision(selectedTournament.id, selectedDivision.id, getMatchAwayId(m) || ''))
          // Regular: both players must be active in division
          : isMatchBetweenActivePlayers(m, selectedTournament.id, selectedDivision.id))
    );

    const divisionStatsBase = computeStandingsFromPlayedMatches(
      playedMatchesThisDivision,
      selectedTournament.id,
      selectedDivision.id
    );

    // Añadimos name desde profiles/historicPlayers usando tu resolver existente (si ya lo tienes),
    // y si no, caemos al roster `players`.
    const divisionStats = divisionStatsBase.map(s => ({
      ...s,
      name: players.find(p => p.id === s.profile_id)?.name || ''
    }));
    const statsById = new Map(divisionStats.map(s => [s.profile_id, s]));


    // Filas finales: TODOS los inscritos con stats (0 si no tienen partidos)
    const rosterRows = players.map(p => {
      const isActive = isPlayerActiveInDivision(selectedTournament.id, selectedDivision.id, p.id);
      const s = isActive ? statsById.get(p.id) : undefined;

      return {
        profile_id: p.id,
        name: p.name,
        isRetired: !isActive,
        points: isActive ? (s?.points ?? 0) : 0,
        wins: isActive ? (s?.wins ?? 0) : 0,
        losses: isActive ? (s?.losses ?? 0) : 0,
        sets_won: isActive ? (s?.sets_won ?? 0) : 0,
        sets_lost: isActive ? (s?.sets_lost ?? 0) : 0,
        games_won: isActive ? (s?.games_won ?? 0) : 0,
        games_lost: isActive ? (s?.games_lost ?? 0) : 0,
        set_diff: isActive ? (s?.set_diff ?? 0) : 0,
        pints: isActive ? (s?.pints ?? 0) : 0,
      };
    }).sort((a, b) => {
      if (a.isRetired !== b.isRetired) return a.isRetired ? 1 : -1;

      return compareByRules(
        a, b,
        selectedDivision.id,
        selectedTournament.id
      );
    });


    // Usaremos el comparador único: victorias → H2H → ratio sets → ratio games
    const rosterSorted = rosterRows;

    const divisionStandings = divisionStats;
    const divLeader = rosterRows[0] ?? null;
    const divTopPintsPlayer = rosterRows.reduce(
      (max, r) => (max == null || r.pints > max.pints ? r : max),
      null as null | typeof rosterRows[number]
    );
    // Avance de partidos y estado de las fichas de los jugadores activos de la división
    const divProgress = isCalibrationTournament
      ? null
      : matchProgress(
          activePlayers.length,
          playedMatchesThisDivision.length,
          matchesPerOpponent(selectedTournament.id, selectedDivision.name)
        );
    const divProfiles = divisionProfileSummary(activePlayers.map(p => p.id), playerCards);
    // El detalle por jugador lo ven administradores, organizadores y el capitán de la división
    const canSeeProfileStatus =
      currentUser?.role === 'admin' ||
      isOrganizer ||
      (!!currentUser && currentUser.id === selectedDivision.captain_profile_id);

    const leader = rosterSorted[0] ?? null;
    const topPintsPlayer = rosterSorted.reduce(
      (max, r) => (max == null || r.pints > max.pints ? r : max),
      null as null | typeof rosterSorted[number]
    );


    // Get all scheduled matches for this division
  const pendingMatches = matches.filter(m =>
    m.division_id === selectedDivision.id &&
    m.tournament_id === selectedTournament.id &&
    m.status === 'pending' &&
    isMatchBetweenActivePlayers(m, selectedTournament.id, selectedDivision.id)
  );

  const scheduledMatches = matches.filter(m =>
    m.division_id === selectedDivision.id &&
    m.tournament_id === selectedTournament.id &&
    m.status === 'scheduled' &&
    isMatchBetweenActivePlayers(m, selectedTournament.id, selectedDivision.id)
  );

  const playedMatches = matches.filter(m =>
    m.division_id === selectedDivision.id &&
    m.tournament_id === selectedTournament.id &&
    m.status === 'played' &&
    !isPlayoffsMatch(m) &&
    isMatchBetweenActivePlayers(m, selectedTournament.id, selectedDivision.id)
  );


    // Player Profile View
    if (selectedPlayer) {
      const player = players.find(p => p.id === selectedPlayer.id);
      const selectedPlayerCard = playerCards.find((pc: PlayerCard) => pc.profile_id === selectedPlayer.id) || null;
      const playerCardView: Partial<PlayerCard> = editingPlayerCard
        ? playerCardForm
        : (selectedPlayerCard ?? {});
      const canEditPlayerCard =
        currentUser?.id === selectedPlayer.id ||
        currentUser?.role === 'admin';

      const selectedPlayerAvatar = avatarSrc(selectedPlayer);
      const selectedPlayerHasAvatar = hasExplicitAvatar(selectedPlayer);
      const currentDivisionName = selectedDivision?.name || '—';

      const firstLeagueEntry = getFirstLeagueEntryForPlayer(
        selectedPlayer.id,
        registrations,
        tournaments
      );

      const firstLeagueTournamentName = firstLeagueEntry?.tournament.name || '—';

      const lastLeagueEntry = getLastLeagueEntryForPlayer(
        selectedPlayer.id,
        registrations,
        tournaments
      );

      const lastLeagueTournamentName = lastLeagueEntry?.tournament.name || '—';
      const lastLeagueDivisionName = lastLeagueEntry
        ? getDivisionNameByIdLocal(lastLeagueEntry.registration.division_id, divisions)
        : '—';

      const lastLeagueResult = lastLeagueEntry
        ? getPrettyLeagueResultForPlayer(
            selectedPlayer.id,
            lastLeagueEntry.registration.tournament_id,
            lastLeagueEntry.registration.division_id,
            matches,
            standings,
            divisions
          )
        : 'Sin torneos de liga';

      const playerStatsSummary = getPlayerStatsSummaryAll(
        selectedPlayer.id,
        registrations,
        tournaments,
        standings,
        matches
      );

      const playerStats = (rosterRows.find(r => r.profile_id === selectedPlayer.id) ?? {
        profile_id: selectedPlayer.id,
        name: selectedPlayer.name,
        points: 0,
        wins: 0,
        losses: 0,
        sets_won: 0,
        sets_lost: 0,
        set_diff: 0,
        pints: 0,
      });
      
      const playerMatches = getPlayerMatches(selectedDivision.id, selectedTournament.id, selectedPlayer.id); 

      const playerMatchesAll = getPlayerMatchesAll(selectedPlayer.id);

      // Calculate upcoming matches against all other players
      const divisionPlayers = getActiveDivisionPlayers(selectedDivision.id, selectedTournament.id);
      const allOpponents = divisionPlayers.filter(p => p.id !== selectedPlayer.id);
      
      const upcomingMatches = allOpponents.filter(opponent => {
        return !playerMatches.played.some(match => {
          const h = getMatchHomeId(match);
          const a = getMatchAwayId(match);
          return (
            (h === selectedPlayer.id && a === opponent.id) ||
            (h === opponent.id && a === selectedPlayer.id)
          );
        }) && !playerMatches.scheduled.some(match => {
          const h = getMatchHomeId(match);
          const a = getMatchAwayId(match);
          return (
            (h === selectedPlayer.id && a === opponent.id) ||
            (h === opponent.id && a === selectedPlayer.id)
          );
        });
      });

      return (
        <div className="min-h-screen bg-gradient-to-br from-emerald-700 via-emerald-800 to-emerald-900">
          <header className="bg-white shadow-lg sticky top-0 z-10">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowNavMenu(v => !v)}
                    className="p-3 sm:p-2 rounded-full hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0"
                    aria-label="Abrir menú"
                    title="Menú"
                  >
                    <svg className="w-7 h-7 sm:w-6 sm:h-6 text-gray-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16"/>
                    </svg>
                  </button>
                  <img src="/ppc-logo.png" alt="PPC Logo" className="w-auto h-10 sm:h-12 md:h-14 lg:h-16 object-contain" />
                  <div className="ml-2">
                    <button
                      onClick={() => {
                        setSelectedPlayer(null); 
                      }}
                      className="text-emerald-700 hover:text-emerald-900 font-semibold text-sm mb-0.5 flex items-center gap-1"
                    >
                      ← Volver a {selectedDivision.name}
                    </button>
                    <h1 className="text-2xl sm:text-3xl font-bold text-gray-800">{uiName(selectedPlayer.name)}</h1>
                  </div>
                </div>

                {currentUser && (
                  <div className="flex items-center gap-2 md:gap-4">
                    <button
                      type="button"
                      onClick={goToMyPlayerProfile}
                      className="min-w-0 max-w-[58vw] md:max-w-none text-right hover:opacity-80 transition hidden sm:block"
                    >
                      <p className="truncate font-semibold text-gray-800">{uiName(currentUser.name)}</p>
                      <p className="truncate text-sm text-gray-600">
                        {currentUserLatestTournamentName}
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={goToMyPlayerProfile}
                      className="rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 shrink-0"
                      aria-label="Ir a mi perfil de jugador"
                      title="Ir a mi perfil de jugador"
                    >
                      <img
                        src={avatarSrc(currentUser)}
                        onError={(e) => { (e.currentTarget as HTMLImageElement).src = '/default-avatar.png'; }}
                        alt="Profile"
                        className="h-10 w-10 rounded-full object-cover ring-1 ring-gray-200 hover:opacity-90 transition"
                      />
                    </button>
                  </div>
                )}

              </div>
            </div>
          </header>
          {renderNavMenu()}

          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
            <div className="mb-8">
              <div className="overflow-x-auto">
                <div className="inline-flex min-w-full sm:min-w-0 items-center gap-2 rounded-[22px] border border-emerald-100 bg-white/90 p-2 shadow-[0_10px_30px_rgba(16,24,40,0.08)] backdrop-blur">
                  <button
                    onClick={() => {
                      setPlayerProfileTab('overview');
                      setEditingPlayerCard(false);
                      setPlayerCardSaveMessage('');
                    }}
                    className={`flex-1 whitespace-nowrap rounded-2xl px-4 py-3 text-sm font-semibold transition ${
                      playerProfileTab === 'overview'
                        ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Overview
                  </button>

                  <button
                    onClick={() => setPlayerProfileTab('ficha')}
                    className={`flex-1 whitespace-nowrap rounded-2xl px-4 py-3 text-sm font-semibold transition ${
                      playerProfileTab === 'ficha'
                        ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Ficha Personal
                  </button>

                  <button
                    onClick={() => {
                      setPlayerProfileTab('stats');
                      setEditingPlayerCard(false);
                      setPlayerCardSaveMessage('');
                    }}
                    className={`flex-1 whitespace-nowrap rounded-2xl px-4 py-3 text-sm font-semibold transition ${
                      playerProfileTab === 'stats'
                        ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Estadísticas
                  </button>
                </div>
              </div>
            </div>

            <div className={`grid grid-cols-1 gap-8 ${playerProfileTab === 'ficha' ? 'lg:grid-cols-1' : 'lg:grid-cols-3'}`}>
              
              {/* Player Profile */}
              {playerProfileTab !== 'ficha' && (
                <div className="lg:col-span-1">
                <div className="bg-white rounded-xl shadow-lg p-6">
                  <div className="text-center mb-6">
                    <div className="w-32 h-32 mx-auto rounded-full overflow-hidden border-4 border-green-100">
                      <img
                        src={avatarSrc(selectedPlayer)}
                        onError={(e) => { (e.currentTarget as HTMLImageElement).src = '/default-avatar.png'; }}
                        alt="Profile"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <h2 className="text-2xl font-bold text-gray-800 mt-4">{uiName(selectedPlayer.name)}</h2>
                    <p className="text-gray-600">{selectedDivision.name} Division</p>
                  </div>

                  <div className="space-y-4">
                    <div className="bg-blue-50 p-4 rounded-lg">
                      <h3 className="font-semibold text-blue-800 mb-2">Disponibilidad</h3>
                      <p className="text-sm text-blue-700">
                        La disponibilidad de este jugador ahora se revisa desde la división.
                      </p>
                    </div>

                    <div className="bg-gray-50 p-4 rounded-lg">
                      <h3 className="font-semibold text-gray-800 mb-2">Locaciones</h3>
                      <div className="flex flex-wrap gap-2">
                        {selectedPlayerAreas.length > 0 ? (
                          selectedPlayerAreas.map(name => (
                            <span key={name} className="bg-gray-100 text-gray-800 text-sm px-3 py-1 rounded-full">
                              {abbreviateLocation(name)}
                            </span>
                          ))
                        ) : (
                          <span className="text-sm text-gray-500">Sin preferencias</span>
                        )}
                      </div>

                      {/* Postcode debajo de Locations */}
                      <div className="mt-3 text-sm text-gray-700">
                        <span className="font-medium">Código Postal:</span>{' '}
                        {selectedPlayer?.postal_code ? (
                          <span>{selectedPlayer.postal_code}</span>
                        ) : (
                          <span className="text-gray-500">—</span>
                        )}
                      </div>
                    </div>

                    <div className="bg-yellow-50 p-4 rounded-lg">
                      <h3 className="font-semibold text-yellow-800 mb-2">Torneos y Divisiones</h3>
                      <div className="space-y-3">
                        <div>
                          <span className="font-medium text-gray-700">Divisiones:</span>
                          <span className="ml-1 font-medium">{selectedDivision.name}</span>
                        </div>

                        <div>
                          <span className="font-medium text-gray-700">Torneos:</span>
                          <div className="flex flex-wrap gap-1 mt-1">
                            <span className="bg-yellow-100 text-yellow-800 text-xs px-2 py-1 rounded">
                              {selectedTournament.name}
                            </span>
                          </div>
                        </div>

                        <div className="pt-3 border-t border-yellow-200">
                          <div className="text-xs uppercase tracking-wide text-gray-500">Último torneo</div>
                          <div className="text-sm font-semibold text-gray-800">{lastLeagueTournamentName}</div>
                        </div>

                        <div>
                          <div className="text-xs uppercase tracking-wide text-gray-500">Última división</div>
                          <div className="text-sm font-semibold text-gray-800">{lastLeagueDivisionName}</div>
                        </div>

                        <div>
                          <div className="text-xs uppercase tracking-wide text-gray-500">Resultado</div>
                          <div className="text-sm font-semibold text-green-700">{lastLeagueResult}</div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              )}

              {/* Player Content */}
              <div className={playerProfileTab === 'ficha' ? 'lg:col-span-1' : 'lg:col-span-2'}>

                {playerProfileTab === 'overview' && (
                  <>
                <div className="bg-white rounded-xl shadow-lg p-6 mb-8">
                  <h2 className="text-2xl font-bold text-gray-800 mb-6">Estadísticas del Jugador - Torneo Actual</h2>
                  
                  <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-8">
                    <div className="text-center p-4 bg-gray-50 rounded-lg">
                      <div className="text-2xl font-bold font-display text-emerald-700">{playerStats.points}</div>
                      <div className="text-sm text-gray-600">Puntos</div>
                    </div>
                    <div className="text-center p-4 bg-gray-50 rounded-lg">
                      <div className="text-2xl font-bold font-display text-emerald-700">{playerStats.wins + playerStats.losses}</div>
                      <div className="text-sm text-gray-600">Partidos Jugados</div>
                    </div>
                    <div className="text-center p-4 bg-gray-50 rounded-lg">
                      <div className="text-2xl font-bold font-display text-emerald-700">{playerStats.pints}</div>
                      <div className="text-sm text-gray-600">Pintas</div>
                    </div>
                    <div className="text-center p-4 bg-gray-50 rounded-lg">
                      <div className="text-2xl font-bold font-display text-emerald-700">{playerStats.sets_won}</div>
                      <div className="text-sm text-gray-600">Sets Ganados</div>
                    </div>
                    <div className="text-center p-4 bg-gray-50 rounded-lg">
                      <div className="text-2xl font-bold text-red-600">{playerStats.set_diff}</div>
                      <div className="text-sm text-gray-600">Diferencial de Sets</div>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead className="bg-gray-50">
                        <tr>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Posición</th>
                          <th className="px-6 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">Jugador</th>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Puntos</th>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">PJ</th>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">DS</th>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">G</th>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">P</th>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">SG</th>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">SP</th>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Pintas</th>
                        </tr>
                      </thead>
                      <tbody className="bg-white divide-y divide-gray-200">
                        <tr className="hover:bg-gray-50">
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="flex items-center">
                              {(() => {
                                const rankIndex = rosterRows.findIndex(r => r.profile_id === selectedPlayer.id);
                                const badgeCls =
                                  rankIndex === 0 ? 'bg-yellow-400 text-yellow-800' :
                                  rankIndex === 1 ? 'bg-gray-300 text-gray-800' :
                                  rankIndex === 2 ? 'bg-orange-300 text-orange-800' :
                                  'bg-gray-100 text-gray-800';
                                return (
                                  <span className={`flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold ${badgeCls}`}>
                                    {rankIndex + 1}
                                  </span>
                                );
                              })()}
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap font-medium text-gray-900">
                            {uiName(selectedPlayer.name)}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap font-bold text-gray-900">{playerStats.points}</td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{playerStats.wins + playerStats.losses}</td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm font-bold text-gray-900">{playerStats.set_diff}</td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-green-600 font-medium">{playerStats.wins}</td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-red-600 font-medium">{playerStats.losses}</td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">{playerStats.sets_won}</td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">{playerStats.sets_lost}</td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="flex items-center">
                              <span className="text-lg">🍻</span>
                              <span className="ml-1 text-sm font-medium">{playerStats.pints}</span>
                            </div>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Match History */}
                <div className="bg-white rounded-xl shadow-lg p-6 mb-8">
                  <div className="flex items-center justify-between mb-6">
                    <h2 className="text-2xl font-bold text-gray-800">Historial de Partidos</h2>
                    <div className="flex rounded-lg border border-gray-200 overflow-hidden">
                      <button
                        onClick={() => setMatchHistoryFilter('official')}
                        className={`px-3 py-1.5 text-xs font-medium transition ${
                          matchHistoryFilter === 'official'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-white text-gray-600 hover:bg-gray-50'
                        }`}
                      >
                        Oficiales
                      </button>
                      <button
                        onClick={() => setMatchHistoryFilter('friendly')}
                        className={`px-3 py-1.5 text-xs font-medium transition ${
                          matchHistoryFilter === 'friendly'
                            ? 'bg-blue-600 text-white'
                            : 'bg-white text-gray-600 hover:bg-gray-50'
                        }`}
                      >
                        Amistosos
                      </button>
                    </div>
                  </div>
                  
                  {(() => {
                    const filteredPlayed = matchHistoryFilter === 'friendly'
                      ? matches.filter(m =>
                          m.match_type === 'friendly' &&
                          m.status === 'played' &&
                          (getMatchHomeId(m) === selectedPlayer.id || getMatchAwayId(m) === selectedPlayer.id)
                        )
                      : playerMatches.played.filter(m => m.match_type !== 'friendly');

                    return filteredPlayed.length > 0 ? (
                    <div className="space-y-4">
                      {playerMatches.played.map((match, index) => {
                        const selectedIsHome = getMatchHomeId(match) === selectedPlayer.id;
                        const opponent = selectedIsHome
                          ? getAnyPlayerById(getMatchAwayId(match))
                          : getAnyPlayerById(getMatchHomeId(match));

                        const selectedBadgeCls = selectedIsHome
                          ? 'bg-green-100 text-green-800'
                          : 'bg-blue-100 text-blue-800';

                        const opponentBadgeCls = selectedIsHome
                          ? 'bg-blue-100 text-blue-800'
                          : 'bg-green-100 text-green-800';

                        const canEdit = currentUser && (
                          currentUser.role === 'admin' ||
                          currentUser.id === match.home_player_id ||
                          currentUser.id === match.away_player_id ||
                          currentUser.id === match.created_by
                        );

                        return (
                          <div key={index} className="border rounded-lg p-4">
                            <div className="flex justify-between items-start mb-2">
                              <div>
                                <h4 className="font-semibold text-gray-800">
                                  {uiName(opponent?.name)}
                                  <span className={`ml-2 px-2 py-0.5 rounded-full text-xs ${opponentBadgeCls}`}>
                                    {selectedIsHome ? 'Visita' : 'Local'}
                                  </span>
                                </h4>

                                <div className="mt-1 text-xs text-gray-500">
                                  {uiName(selectedPlayer.name)}
                                  <span className={`ml-2 px-2 py-0.5 rounded-full text-xs ${selectedBadgeCls}`}>
                                    {selectedIsHome ? 'Local' : 'Visita'}
                                  </span>
                                </div>
                              </div>

                              <div className="text-right">
                                <div className="text-sm font-semibold text-blue-600">{formatDateLocal(match.date)}</div>
                                <div className="text-sm text-gray-600">{scoreLine(match, selectedPlayer.id)}</div>
                              </div>
                            </div>

                            <div className="text-sm text-gray-600">
                              <span className="font-medium">Location: </span>
                              {match.location_details || locations.find(l => l.id === match.location_id)?.name || 'TBD'}
                            </div>

                            {(match.player1_had_pint || match.player2_had_pint) && (
                              <div className="mt-1 text-sm text-purple-600 flex items-center">
                                <span className="text-lg">🍻</span>
                                <span className="ml-1">Tomaron {match.player1_pints} pintas cada uno</span>
                              </div>
                            )}

                            {match.anecdote && (
                              <div className="mt-1 text-sm text-gray-500 italic">
                                💬 {match.anecdote}
                              </div>
                            )}

                            {canEdit && (
                              <div className="mt-3 flex justify-end">
                                <button
                                  onClick={() => openEditResult(match)}
                                  className="text-xs text-amber-600 hover:text-amber-800 underline underline-offset-2 transition"
                                >
                                  Editar resultado
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-gray-500">{matchHistoryFilter === 'friendly' ? 'Sin partidos amistosos.' : 'Sin historial de partidos todavía.'}</p>
                  );
                  })()}
                </div>

                {playerMatches.scheduled.length > 0 && (
                  <div className="bg-white rounded-xl shadow-lg p-6 mb-8">
                    <h2 className="text-2xl font-bold text-gray-800 mb-4">Partidos Agendados</h2>
                    <div className="space-y-3">
                      {playerMatches.scheduled.map((match, idx) => {
                        const selectedIsHome = getMatchHomeId(match) === selectedPlayer.id;
                        const opponent = selectedIsHome
                          ? getAnyPlayerById(getMatchAwayId(match))
                          : getAnyPlayerById(getMatchHomeId(match));
                        const loc = match.location_details || locations.find(l => l.id === match.location_id)?.name || 'Por definir';
                        const isMyMatch = currentUser && (
                          currentUser.id === match.home_player_id ||
                          currentUser.id === match.away_player_id ||
                          currentUser.id === match.created_by
                        );
                        const isAdminUser = currentUser?.role === 'admin';

                        return (
                          <div key={idx} className="border border-gray-200 rounded-lg p-4">
                            <div className="flex justify-between items-start mb-2">
                              <div>
                                <h4 className="font-semibold text-gray-800">
                                  {uiName(opponent?.name)}
                                  <span className={`ml-2 px-2 py-0.5 rounded-full text-xs ${selectedIsHome ? 'bg-blue-100 text-blue-800' : 'bg-green-100 text-green-800'}`}>
                                    {selectedIsHome ? 'Visita' : 'Local'}
                                  </span>
                                </h4>
                                <div className="mt-1 text-xs text-gray-500">
                                  {uiName(selectedPlayer.name)}
                                  <span className={`ml-2 px-2 py-0.5 rounded-full text-xs ${selectedIsHome ? 'bg-green-100 text-green-800' : 'bg-blue-100 text-blue-800'}`}>
                                    {selectedIsHome ? 'Local' : 'Visita'}
                                  </span>
                                </div>
                              </div>
                              <span className="shrink-0 text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                                {match.status === 'scheduled' ? 'Confirmado' : 'Pendiente'}
                              </span>
                            </div>
                            <div className="text-xs text-gray-500 space-y-0.5 mb-3">
                              {match.date && <div>📅 {formatDateLocal(match.date)}{match.time ? ` · ${match.time.slice(0,5)}` : ''}</div>}
                              <div>📍 {loc}</div>
                            </div>
                            <div className="flex flex-wrap items-center gap-4 pt-1 border-t border-gray-100">
                              {(isMyMatch || isAdminUser) && (
                                <>
                                  <button onClick={() => openEditSchedule(match)}
                                    className="text-xs text-blue-600 hover:text-blue-800 underline underline-offset-2">
                                    Editar horario
                                  </button>
                                  <button onClick={() => {
                                    const currentSets = matchSets.filter(s => s.match_id === match.id)
                                      .sort((a,b) => (a.set_number??0)-(b.set_number??0))
                                      .map(s => ({ score1: String(s.p1_games??''), score2: String(s.p2_games??'') }));
                                    setEditedMatchData({ sets: currentSets.length > 0 ? currentSets : [{score1:'',score2:''}], hadPint: false, pintsCount: '1', anecdote: '' });
                                    setEditingMatch(match);
                                  }} className="text-xs text-emerald-600 hover:text-emerald-800 underline underline-offset-2">
                                    Agregar resultado
                                  </button>
                                  <button onClick={() => handleDeleteScheduledMatch(match)}
                                    className="text-xs text-red-500 hover:text-red-700 underline underline-offset-2 ml-auto">
                                    Eliminar
                                  </button>
                                </>
                              )}
                              {match.date && (isMyMatch || isAdminUser) && (
                                <AddToCalendarButton match={match} />
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}


                {/* Upcoming Matches */}
                {upcomingMatches.length > 0 && (
                  <div className="bg-white rounded-xl shadow-lg p-6 mb-8">
                    <h2 className="text-2xl font-bold text-gray-800 mb-6">Próximos Partidos</h2>
                    <div className="space-y-4">
                      {upcomingMatches.map((opponent, index) => {
                        const homeId = computeHomeForPair(
                          selectedDivision.id,
                          selectedTournament.id,
                          selectedPlayer.id,
                          opponent.id
                        );

                        const selectedIsHome = homeId === selectedPlayer.id;

                        const selectedBadgeCls = selectedIsHome
                          ? 'bg-green-100 text-green-800'
                          : 'bg-blue-100 text-blue-800';

                        const opponentBadgeCls = selectedIsHome
                          ? 'bg-blue-100 text-blue-800'
                          : 'bg-green-100 text-green-800';

                        const awayId = selectedIsHome ? opponent.id : selectedPlayer.id;
                        const isInlineScheduleOpen = inlineScheduleOpponent === opponent.id;

                        return (
                          <div key={index} className="border rounded-lg p-4">
                            <div className="flex flex-col md:flex-row md:justify-between md:items-center gap-4">
                              <div>
                                <h4 className="font-semibold text-gray-800">
                                  {uiName(opponent.name)}
                                  <span className={`ml-2 px-2 py-0.5 rounded-full text-xs ${opponentBadgeCls}`}>
                                    {selectedIsHome ? 'Visita' : 'Local'}
                                  </span>
                                </h4>

                                <div className="mt-1 text-xs text-gray-500">
                                  {uiName(selectedPlayer.name)}
                                  <span className={`ml-2 px-2 py-0.5 rounded-full text-xs ${selectedBadgeCls}`}>
                                    {selectedIsHome ? 'Local' : 'Visita'}
                                  </span>
                                </div>
                              </div>

                              {(() => {
                                if (hasActiveMatchWith(
                                  selectedPlayer.id,
                                  opponent.id,
                                  selectedTournament.id,
                                  selectedDivision.id
                                )) {
                                  return (
                                    <button
                                      className="bg-gray-300 text-gray-600 px-4 py-2 rounded-lg cursor-not-allowed"
                                      disabled
                                      title="Ya existe un partido agendado entre ustedes"
                                    >
                                      Ya está agendado
                                    </button>
                                  );
                                }

                                return (
                                  <button
                                    className="bg-emerald-600 text-white px-4 py-2 rounded-lg hover:bg-emerald-700 transition duration-200"
                                    onClick={() => {
                                      setInlineScheduleOpponent(isInlineScheduleOpen ? null : opponent.id);
                                      setInlineScheduleData({ date: '', time: '', location: '', location_details: '' });
                                    }}
                                  >
                                    {isInlineScheduleOpen ? 'Cancelar' : 'Agendar Partido'}
                                  </button>
                                );
                              })()}
                            </div>

                            {/* Inline schedule form */}
                            {isInlineScheduleOpen && (
                              <div className="mt-4 pt-4 border-t border-gray-200">
                                <div className="flex items-center gap-2 mb-3 text-sm text-gray-600">
                                  <span className="font-medium">{uiName(selectedPlayer.name)}</span>
                                  <span className="text-gray-500">vs</span>
                                  <span className="font-medium">{uiName(opponent.name)}</span>
                                </div>
                                <form
                                  onSubmit={async (e) => {
                                    e.preventDefault();
                                    if (!inlineScheduleData.date) {
                                      return alert('Selecciona una fecha.');
                                    }
                                    try {
                                      setLoading(true);
                                      const locationId = locations.find(l => l.name === inlineScheduleData.location)?.id || null;
                                      const hour = inlineScheduleData.time ? parseInt(inlineScheduleData.time.split(':')[0], 10) : NaN;
                                      let timeBlock = null;
                                      if (!isNaN(hour)) {
                                        if (hour >= 7 && hour < 12) timeBlock = 'Morning';
                                        else if (hour >= 12 && hour < 18) timeBlock = 'Afternoon';
                                        else if (hour >= 18 && hour < 23) timeBlock = 'Evening';
                                      }

                                      const { error } = await supabase.from('matches').insert({
                                        tournament_id: selectedTournament!.id,
                                        division_id: selectedDivision!.id,
                                        date: inlineScheduleData.date,
                                        time: inlineScheduleData.time || null,
                                        time_block: timeBlock,
                                        location_id: locationId || null,
                                        location_details: inlineScheduleData.location_details || null,
                                        status: 'scheduled',
                                        home_player_id: homeId,
                                        away_player_id: awayId,
                                        created_by: session?.user.id,
                                      });
                                      if (error) throw error;

                                      await fetchData(session?.user.id);
                                      setInlineScheduleOpponent(null);
                                      alert('¡Partido agendado!');

                                      // Push notification (fire-and-forget)
                                      const actorId = session?.user.id;
                                      const isActorPlayer = actorId === homeId || actorId === awayId;
                                      const locationName = locations.find(l => l.name === inlineScheduleData.location)?.name || inlineScheduleData.location_details || undefined;

                                      if (isActorPlayer) {
                                        const recipientId = actorId === homeId ? awayId : homeId;
                                        const rivalName = profiles.find(p => p.id === actorId)?.name || 'Rival';
                                        const payload = buildMatchScheduledPayload(
                                          { date: inlineScheduleData.date, time: inlineScheduleData.time, division_id: selectedDivision!.id } as any,
                                          rivalName,
                                          locationName
                                        );
                                        sendPushNotification(recipientId, payload.title, payload.body, payload.url, payload.actions);
                                      } else {
                                        const rivalForHome = profiles.find(p => p.id === awayId)?.name || 'Rival';
                                        const rivalForAway = profiles.find(p => p.id === homeId)?.name || 'Rival';
                                        const payloadHome = buildMatchScheduledPayload(
                                          { date: inlineScheduleData.date, time: inlineScheduleData.time, division_id: selectedDivision!.id } as any,
                                          rivalForHome,
                                          locationName
                                        );
                                        const payloadAway = buildMatchScheduledPayload(
                                          { date: inlineScheduleData.date, time: inlineScheduleData.time, division_id: selectedDivision!.id } as any,
                                          rivalForAway,
                                          locationName
                                        );
                                        sendPushNotification(homeId, payloadHome.title, payloadHome.body, payloadHome.url, payloadHome.actions);
                                        sendPushNotification(awayId, payloadAway.title, payloadAway.body, payloadAway.url, payloadAway.actions);
                                      }
                                    } catch (err: any) {
                                      alert(`Error: ${err.message}`);
                                    } finally {
                                      setLoading(false);
                                    }
                                  }}
                                  className="space-y-3"
                                >
                                  <div className="grid grid-cols-2 gap-3">
                                    <div>
                                      <label className="block text-xs font-medium text-gray-600 mb-1">Fecha *</label>
                                      <input
                                        type="date"
                                        required
                                        min={minDateToday}
                                        value={inlineScheduleData.date}
                                        onChange={(e) => setInlineScheduleData(prev => ({ ...prev, date: e.target.value }))}
                                        className="w-full text-sm rounded-lg border-gray-300 focus:border-emerald-500 focus:ring-emerald-500"
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-xs font-medium text-gray-600 mb-1">Hora</label>
                                      <select
                                        value={inlineScheduleData.time}
                                        onChange={(e) => setInlineScheduleData(prev => ({ ...prev, time: e.target.value }))}
                                        className="w-full text-sm rounded-lg border-gray-300 focus:border-emerald-500 focus:ring-emerald-500"
                                      >
                                        <option value="">—</option>
                                        {Array.from({ length: 30 }, (_, i) => {
                                          const h = 7 + Math.floor(i / 2);
                                          const m = (i % 2) * 30;
                                          const val = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
                                          return <option key={val} value={val}>{val}</option>;
                                        })}
                                      </select>
                                    </div>
                                  </div>
                                  <div className="grid grid-cols-2 gap-3">
                                    <div>
                                      <label className="block text-xs font-medium text-gray-600 mb-1">Lugar (Opcional)</label>
                                      <select
                                        value={inlineScheduleData.location}
                                        onChange={(e) => setInlineScheduleData(prev => ({ ...prev, location: e.target.value }))}
                                        className="w-full text-sm rounded-lg border-gray-300 focus:border-emerald-500 focus:ring-emerald-500"
                                      >
                                        <option value="">— Seleccionar —</option>
                                        {locations.map(l => (
                                          <option key={l.id} value={l.name}>{l.name}</option>
                                        ))}
                                      </select>
                                    </div>
                                    <div>
                                      <label className="block text-xs font-medium text-gray-600 mb-1">Detalle (Opcional)</label>
                                      <input
                                        type="text"
                                        placeholder="Ej: Highbury, Court 5"
                                        value={inlineScheduleData.location_details}
                                        onChange={(e) => setInlineScheduleData(prev => ({ ...prev, location_details: e.target.value }))}
                                        className="w-full text-sm rounded-lg border-gray-300 focus:border-emerald-500 focus:ring-emerald-500"
                                      />
                                    </div>
                                  </div>
                                  <button
                                    type="submit"
                                    disabled={loading || !inlineScheduleData.date}
                                    className="w-full bg-emerald-600 text-white py-2.5 rounded-lg font-medium hover:bg-emerald-700 disabled:opacity-50 transition text-sm"
                                  >
                                    {loading ? 'Agendando...' : '✅ Confirmar partido'}
                                  </button>
                                </form>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                
                {/* Cara a Cara */}
                <div className="bg-white rounded-xl shadow-lg p-6">
                  <h2 className="text-2xl font-bold text-gray-800 mb-6">Partidos Cara a Cara</h2>

                  {playerMatchesAll.played.length > 0 ? (
                    <div className="space-y-6">
                      {(() => {
                        // Build opponent list from ALL played matches (across tournaments)
                        const oppIds = new Set<string>();

                        playerMatchesAll.played.forEach(m => {
                          const a = getMatchHomeId(m);
                          const b = getMatchAwayId(m);
                          if (!a || !b) return;

                          if (a === selectedPlayer.id) oppIds.add(b);
                          else if (b === selectedPlayer.id) oppIds.add(a);
                        });

                        const opponents = Array.from(oppIds)
                          .map(id => getAnyPlayerById(id))
                          .filter(Boolean) as { id: string; name?: string | null; avatar_url?: string | null }[];

                        // Sort by most recent match vs that opponent (optional but nice)
                        opponents.sort((o1, o2) => {
                          const last1 = playerMatchesAll.played
                            .filter(m =>
                              (getMatchHomeId(m) === selectedPlayer.id && getMatchAwayId(m) === o1.id) ||
                              (getMatchHomeId(m) === o1.id && getMatchAwayId(m) === selectedPlayer.id)
                            )
                            .sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0]?.date ?? '';
                          const last2 = playerMatchesAll.played
                            .filter(m =>
                              (getMatchHomeId(m) === selectedPlayer.id && getMatchAwayId(m) === o2.id) ||
                              (getMatchHomeId(m) === o2.id && getMatchAwayId(m) === selectedPlayer.id)
                            )
                            .sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0]?.date ?? '';
                          return (last2 || '').localeCompare(last1 || '');
                        });

                        return opponents.map(opponent => {
                          const h2hMatches = playerMatchesAll.played
                            .filter(match =>
                              (getMatchHomeId(match) === selectedPlayer.id && getMatchAwayId(match) === opponent.id) ||
                              (getMatchHomeId(match) === opponent.id && getMatchAwayId(match) === selectedPlayer.id)
                            )
                            .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.time || '').localeCompare(a.time || ''));

                          if (h2hMatches.length === 0) return null;

                          // Calculate global head-to-head stats
                          let wins = 0;
                          let losses = 0;
                          let totalSetsWon = 0;
                          let totalSetsLost = 0;

                          h2hMatches.forEach(match => {
                            if (getMatchHomeId(match) === selectedPlayer.id) {
                              totalSetsWon += match.player1_sets_won;
                              totalSetsLost += match.player2_sets_won;
                              if (match.player1_sets_won > match.player2_sets_won) wins++;
                              else losses++;
                            } else {
                              totalSetsWon += match.player2_sets_won;
                              totalSetsLost += match.player1_sets_won;
                              if (match.player2_sets_won > match.player1_sets_won) wins++;
                              else losses++;
                            }
                          });

                          return (
                            <div key={opponent.id} className="border rounded-lg p-4">
                              <div className="flex justify-between items-center mb-4">
                                <h3 className="font-semibold text-gray-800 text-lg">
                                  {uiName(opponent.name)}
                                </h3>
                                <div className="bg-gray-50 px-3 py-1 rounded-lg">
                                  <span className="text-green-600 font-medium">{wins}W</span> -{' '}
                                  <span className="text-red-600 font-medium">{losses}L</span>
                                </div>
                              </div>

                              <div className="space-y-3 mb-4">
                                <div className="flex justify-between text-sm">
                                  <span className="text-gray-600">Total Sets:</span>
                                  <span className="font-medium">{totalSetsWon}-{totalSetsLost}</span>
                                </div>
                              </div>

                              <div className="space-y-2">
                                {h2hMatches.map((match, index) => (
                                  <div key={index} className="border-t pt-2">
                                    <div className="flex justify-between items-start">
                                      <div>
                                        {/* ✅ Tournament (and division) instead of repeating names */}
                                        <p className="text-sm font-medium text-gray-800">
                                          {getTournamentNameById(match.tournament_id)}
                                          {getDivisionNameById(match.division_id) ? ` · ${getDivisionNameById(match.division_id)}` : ''}
                                        </p>
                                        <p className="text-xs text-gray-500">
                                          {formatDate(new Date(match.date))}
                                          {(() => {
                                            const loc = match.location_details || locations.find(l => l.id === match.location_id)?.name;
                                            return loc ? ` | ${loc}` : '';
                                          })()}
                                        </p>
                                      </div>

                                      <div className="text-right">
                                        {/* ✅ Result on the right */}
                                        <p className="text-sm font-medium">
                                          {scoreLine(match, selectedPlayer.id)}
                                        </p>
                                        {(match.player1_had_pint || match.player2_had_pint) && (
                                          <p className="text-xs text-purple-600 flex items-center justify-end">
                                            <span className="text-lg">🍻</span>
                                            <span className="ml-1">{match.player1_pints}</span>
                                          </p>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        });
                      })()}
                    </div>
                  ) : (
                    <div className="text-center py-8 text-gray-500">
                      Sin partidos cara a cara disponibles
                    </div>
                  )}
                </div>
                  </>
                )}

                {playerProfileTab === 'ficha' && (
                  <div className="space-y-8 mb-8">

                    {canEditPlayerCard && editingPlayerCard && (
                      <div className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-[0_16px_45px_rgba(15,23,42,0.06)]">
                        <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                          <div>
                            <h3 className="text-xl font-bold text-slate-900">Editar ficha</h3>
                            <p className="text-sm text-slate-500">
                              Estos datos solo se muestran en modo edición para el jugador o admin.
                            </p>
                          </div>
                        </div>

                        <div className="space-y-8">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="bg-gray-50 rounded-xl p-4">
                              <div className="text-xs uppercase tracking-wide text-gray-500 mb-1">Nickname</div>
                              <input
                                type="text"
                                value={playerCardForm.nickname || ''}
                                onChange={(e) =>
                                  setPlayerCardForm({ ...playerCardForm, nickname: e.target.value })
                                }
                                className="w-full border rounded-lg px-3 py-2"
                              />
                            </div>

                            <div className="bg-gray-50 rounded-xl p-4">
                              <div className="text-xs uppercase tracking-wide text-gray-500 mb-1">Fecha de nacimiento</div>
                              <input
                                type="text"
                                inputMode="numeric"
                                placeholder="dd/mm/yyyy"
                                value={birthDateInput}
                                onChange={(e) => {
                                  let value = e.target.value.replace(/[^\d/]/g, '');

                                  if (value.length === 2 && !value.includes('/')) value += '/';
                                  if (value.length === 5 && value.split('/').length === 2) value += '/';
                                  if (value.length > 10) value = value.slice(0, 10);

                                  setBirthDateInput(value);
                                }}
                                onBlur={() => {
                                  if (!birthDateInput.trim()) {
                                    setPlayerCardForm({
                                      ...playerCardForm,
                                      birth_date: null,
                                    });
                                    return;
                                  }

                                  const iso = parseDDMMYYYYToISO(birthDateInput);

                                  if (!iso) {
                                    alert('La fecha debe ser válida y estar en formato dd/mm/yyyy');
                                    return;
                                  }

                                  setPlayerCardForm({
                                    ...playerCardForm,
                                    birth_date: iso,
                                  });
                                }}
                                className="w-full border rounded-lg px-3 py-2"
                              />
                            </div>

                            <div className="bg-gray-50 rounded-xl p-4">
                              <div className="text-xs uppercase tracking-wide text-gray-500 mb-1">Peso (kg)</div>
                              <input
                                type="number"
                                min="0"
                                value={playerCardForm.weight_kg ?? ''}
                                onChange={(e) =>
                                  setPlayerCardForm({
                                    ...playerCardForm,
                                    weight_kg: e.target.value === '' ? null : Number(e.target.value),
                                  })
                                }
                                className="w-full border rounded-lg px-3 py-2"
                              />
                            </div>

                            <div className="bg-gray-50 rounded-xl p-4">
                              <div className="text-xs uppercase tracking-wide text-gray-500 mb-1">Altura (cm)</div>
                              <input
                                type="number"
                                min="0"
                                value={playerCardForm.height_cm ?? ''}
                                onChange={(e) =>
                                  setPlayerCardForm({
                                    ...playerCardForm,
                                    height_cm: e.target.value === '' ? null : Number(e.target.value),
                                  })
                                }
                                className="w-full border rounded-lg px-3 py-2"
                              />
                            </div>

                            <div className="bg-gray-50 rounded-xl p-4">
                              <div className="text-xs uppercase tracking-wide text-gray-500 mb-1">Nacionalidad</div>
                              <input
                                type="text"
                                value={playerCardForm.nationality || ''}
                                onChange={(e) =>
                                  setPlayerCardForm({ ...playerCardForm, nationality: e.target.value })
                                }
                                className="w-full border rounded-lg px-3 py-2"
                              />
                            </div>

                            <div className="bg-gray-50 rounded-xl p-4">
                              <div className="text-xs uppercase tracking-wide text-gray-500 mb-1">Lugar de nacimiento</div>
                              <input
                                type="text"
                                value={playerCardForm.birth_place || ''}
                                onChange={(e) =>
                                  setPlayerCardForm({ ...playerCardForm, birth_place: e.target.value })
                                }
                                className="w-full border rounded-lg px-3 py-2"
                              />
                            </div>

                            <div className="bg-gray-50 rounded-xl p-4">
                              <div className="text-xs uppercase tracking-wide text-gray-500 mb-1">Mano hábil</div>
                              <input
                                type="text"
                                value={playerCardForm.dominant_hand || ''}
                                onChange={(e) =>
                                  setPlayerCardForm({ ...playerCardForm, dominant_hand: e.target.value })
                                }
                                className="w-full border rounded-lg px-3 py-2"
                              />
                            </div>

                            <div className="bg-gray-50 rounded-xl p-4">
                              <div className="text-xs uppercase tracking-wide text-gray-500 mb-1">Revés</div>
                              <input
                                type="text"
                                value={playerCardForm.backhand_style || ''}
                                onChange={(e) =>
                                  setPlayerCardForm({ ...playerCardForm, backhand_style: e.target.value })
                                }
                                className="w-full border rounded-lg px-3 py-2"
                              />
                            </div>

                            <div className="bg-gray-50 rounded-xl p-4 md:col-span-2">
                              <div className="text-xs uppercase tracking-wide text-gray-500 mb-1">Objetivo PPC</div>
                              <input
                                type="text"
                                value={playerCardForm.ppc_objective || ''}
                                onChange={(e) =>
                                  setPlayerCardForm({ ...playerCardForm, ppc_objective: e.target.value })
                                }
                                className="w-full border rounded-lg px-3 py-2"
                              />
                            </div>

                            <div className="bg-gray-50 rounded-xl p-4">
                              <div className="text-xs uppercase tracking-wide text-gray-500 mb-1">Golpe favorito</div>
                              <input
                                type="text"
                                value={playerCardForm.favourite_shot || ''}
                                onChange={(e) =>
                                  setPlayerCardForm({ ...playerCardForm, favourite_shot: e.target.value })
                                }
                                className="w-full border rounded-lg px-3 py-2"
                              />
                            </div>

                            <div className="bg-gray-50 rounded-xl p-4">
                              <div className="text-xs uppercase tracking-wide text-gray-500 mb-1">Superficie favorita</div>
                              <input
                                type="text"
                                value={playerCardForm.favourite_surface || ''}
                                onChange={(e) =>
                                  setPlayerCardForm({ ...playerCardForm, favourite_surface: e.target.value })
                                }
                                className="w-full border rounded-lg px-3 py-2"
                              />
                            </div>

                            <div className="bg-gray-50 rounded-xl p-4">
                              <div className="text-xs uppercase tracking-wide text-gray-500 mb-1">Jugador favorito</div>
                              <input
                                type="text"
                                value={playerCardForm.favourite_player || ''}
                                onChange={(e) =>
                                  setPlayerCardForm({ ...playerCardForm, favourite_player: e.target.value })
                                }
                                className="w-full border rounded-lg px-3 py-2"
                              />
                            </div>

                            <div className="bg-gray-50 rounded-xl p-4">
                              <div className="text-xs uppercase tracking-wide text-gray-500 mb-1">Marca raqueta</div>
                              <input
                                type="text"
                                value={playerCardForm.racket_brand || ''}
                                onChange={(e) =>
                                  setPlayerCardForm({ ...playerCardForm, racket_brand: e.target.value })
                                }
                                className="w-full border rounded-lg px-3 py-2"
                              />
                            </div>

                            <div className="bg-gray-50 rounded-xl p-4">
                              <div className="text-xs uppercase tracking-wide text-gray-500 mb-1">Modelo raqueta</div>
                              <input
                                type="text"
                                value={playerCardForm.racket_model || ''}
                                onChange={(e) =>
                                  setPlayerCardForm({ ...playerCardForm, racket_model: e.target.value })
                                }
                                className="w-full border rounded-lg px-3 py-2"
                              />
                            </div>

                            <div className="bg-gray-50 rounded-xl p-4">
                              <div className="text-xs uppercase tracking-wide text-gray-500 mb-1">Inicio en tenis</div>
                              <input
                                type="number"
                                min="1900"
                                max="2100"
                                value={playerCardForm.tennis_start_year ?? ''}
                                onChange={(e) =>
                                  setPlayerCardForm({
                                    ...playerCardForm,
                                    tennis_start_year: e.target.value === '' ? null : Number(e.target.value),
                                  })
                                }
                                className="w-full border rounded-lg px-3 py-2"
                              />
                            </div>
                          </div>

                          <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                            <button
                              onClick={() => {
                                setEditingPlayerCard(false);
                                setPlayerCardForm({});
                                setBirthDateInput('');
                                setPlayerCardSaveMessage('');
                              }}
                              className="rounded-2xl border border-slate-300 bg-white px-5 py-3 font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              Cancelar
                            </button>

                            <button
                              onClick={async () => {
                                try {
                                  setSavingPlayerCard(true);

                                  if (birthDateInput.trim()) {
                                    const iso = parseDDMMYYYYToISO(birthDateInput);
                                    if (!iso) {
                                      alert('La fecha de nacimiento debe ser válida y estar en formato dd/mm/yyyy');
                                      return;
                                    }
                                    playerCardForm.birth_date = iso;
                                  }

                                  const { age, ...rest } = playerCardForm;

                                  const payload = {
                                    profile_id: selectedPlayer.id,
                                    ...rest,
                                  };

                                  const { data, error } = await supabase
                                    .from('player_cards')
                                    .upsert(payload, { onConflict: 'profile_id' })
                                    .select()
                                    .single();

                                  if (error) throw error;

                                  if (data) {
                                    setPlayerCards((prev) => {
                                      const filtered = prev.filter(
                                        (pc) => pc.profile_id !== selectedPlayer.id
                                      );
                                      return [...filtered, data as PlayerCard];
                                    });
                                  }

                                  setEditingPlayerCard(false);
                                  setPlayerCardForm({});
                                  setPlayerCardSaveMessage('Ficha guardada correctamente.');

                                  setTimeout(() => {
                                    setPlayerCardSaveMessage('');
                                  }, 3000);
                                } catch (err) {
                                  console.error(err);
                                  alert('Error guardando ficha');
                                } finally {
                                  setSavingPlayerCard(false);
                                }
                              }}
                              className="rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 px-5 py-3 font-semibold text-white shadow hover:opacity-95"
                            >
                              {savingPlayerCard ? 'Guardando...' : 'Guardar cambios'}
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="rounded-[28px] border border-emerald-100 bg-gradient-to-br from-white via-emerald-50/40 to-teal-50/50 p-4 sm:p-6 shadow-[0_16px_50px_rgba(15,23,42,0.06)]">
                      <div className="space-y-4">
                        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between mb-4">
                          <div className="px-1">
                            <h2 className="text-2xl font-bold text-slate-900">Ficha Personal</h2>
                            <p className="text-sm text-slate-500 mt-1">
                              Perfil visual del jugador dentro de PPC
                            </p>
                          </div>

                          {canEditPlayerCard && !editingPlayerCard && (
                            <button
                              onClick={() => {
                                const initialCard =
                                  selectedPlayerCard || {
                                    profile_id: selectedPlayer.id,
                                    nickname: '',
                                    age: null,
                                    birth_date: null,
                                    weight_kg: null,
                                    height_cm: null,
                                    nationality: '',
                                    birth_place: '',
                                    dominant_hand: '',
                                    backhand_style: '',
                                    ppc_objective: '',
                                    favourite_shot: '',
                                    favourite_surface: '',
                                    favourite_player: '',
                                    racket_brand: '',
                                    racket_model: '',
                                    tennis_start_year: null,
                                  };

                                setPlayerCardForm(initialCard);
                                setBirthDateInput(formatISOToDDMMYYYY(initialCard.birth_date));
                                
                                setPlayerCardSaveMessage('');
                                setEditingPlayerCard(true);
                              }}
                              className="inline-flex items-center justify-center rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 px-5 py-3 text-sm font-semibold text-white shadow hover:opacity-95 transition"
                            >
                              {selectedPlayerCard ? 'Editar ficha' : 'Crear ficha'}
                            </button>
                          )}
                        </div>

                        {playerCardSaveMessage && (
                          <div className="mb-6 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
                            {playerCardSaveMessage}
                          </div>
                        )}

                        <PlayerShowcaseCard
                          player={selectedPlayer}
                          avatarUrl={selectedPlayerAvatar}
                          hasAvatar={selectedPlayerHasAvatar}
                          playerCard={playerCardView}
                          firstLeagueTournamentName={firstLeagueTournamentName}
                          lastLeagueResult={lastLeagueResult}
                          currentDivisionName={currentDivisionName}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {playerProfileTab === 'stats' && (
                  <div className="space-y-8">
                    <div className="bg-white rounded-xl shadow-lg p-6">
                      <div className="mb-6">
                        <h2 className="text-2xl font-bold text-gray-800">Estadísticas</h2>
                        <p className="text-sm text-gray-500 mt-1">
                          Resumen general del rendimiento del jugador en PPC
                        </p>
                      </div>

                      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                        <div className="bg-gray-50 rounded-xl p-4 text-center">
                          <div className="text-2xl font-bold font-display text-emerald-700">{playerStatsSummary.tournamentsPlayed}</div>
                          <div className="text-sm text-gray-600">Torneos jugados</div>
                        </div>

                        <div className="bg-gray-50 rounded-xl p-4 text-center">
                          <div className="text-2xl font-bold text-indigo-600">{playerStatsSummary.divisionsPlayed}</div>
                          <div className="text-sm text-gray-600">Divisiones jugadas</div>
                        </div>

                        <div className="bg-gray-50 rounded-xl p-4 text-center">
                          <div className="text-2xl font-bold font-display text-emerald-700">{playerStatsSummary.matchesPlayed}</div>
                          <div className="text-sm text-gray-600">Partidos jugados</div>
                        </div>

                        <div className="bg-gray-50 rounded-xl p-4 text-center">
                          <div className="text-2xl font-bold text-emerald-600">{playerStatsSummary.winRate.toFixed(1)}%</div>
                          <div className="text-sm text-gray-600">% Victorias</div>
                        </div>
                      </div>
                    </div>

                    <div className="bg-white rounded-xl shadow-lg p-6">
                      <h3 className="text-lg font-semibold text-gray-800 mb-4">Rendimiento</h3>
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                        <div className="bg-green-50 rounded-xl p-4 text-center">
                          <div className="text-2xl font-bold text-green-700">{playerStatsSummary.wins}</div>
                          <div className="text-sm text-gray-600">Ganados</div>
                        </div>

                        <div className="bg-red-50 rounded-xl p-4 text-center">
                          <div className="text-2xl font-bold text-red-600">{playerStatsSummary.losses}</div>
                          <div className="text-sm text-gray-600">Perdidos</div>
                        </div>

                        <div className="bg-orange-50 rounded-xl p-4 text-center">
                          <div className="text-2xl font-bold font-display text-emerald-700">{playerStatsSummary.setDiff}</div>
                          <div className="text-sm text-gray-600">Dif. sets</div>
                        </div>

                        <div className="bg-yellow-50 rounded-xl p-4 text-center">
                          <div className="text-2xl font-bold text-yellow-700">{playerStatsSummary.gameDiff}</div>
                          <div className="text-sm text-gray-600">Dif. juegos</div>
                        </div>
                      </div>
                    </div>

                    <div className="bg-white rounded-xl shadow-lg p-6">
                      <div className="mb-4">
                        <h3 className="text-lg font-semibold text-gray-800">Pinta Post</h3>
                        <p className="text-sm text-gray-500 mt-1">
                          Estadísticas disponibles desde Edición 4 en adelante
                        </p>
                      </div>
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                        <div className="bg-purple-50 rounded-xl p-4 text-center">
                          <div className="text-2xl font-bold font-display text-emerald-700">{playerStatsSummary.totalPints}</div>
                          <div className="text-sm text-gray-600">Pintas totales</div>
                        </div>

                        <div className="bg-pink-50 rounded-xl p-4 text-center">
                          <div className="text-2xl font-bold text-pink-600">{playerStatsSummary.pintMatches}</div>
                          <div className="text-sm text-gray-600">Partidos con pinta</div>
                        </div>

                        <div className="bg-fuchsia-50 rounded-xl p-4 text-center">
                          <div className="text-2xl font-bold text-fuchsia-600">{playerStatsSummary.avgPintsPerMatch.toFixed(1)}</div>
                          <div className="text-sm text-gray-600">Promedio por partido</div>
                        </div>

                        <div className="bg-violet-50 rounded-xl p-4 text-center">
                          <div className="text-2xl font-bold text-violet-600">{playerStatsSummary.pintMatchRate.toFixed(1)}%</div>
                          <div className="text-sm text-gray-600">% de partidos con pint</div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Partidos agendados (todos) */}
                {(() => {
                  if (!selectedPlayer || !selectedTournament || !selectedDivision) return null;

                  // Todos los partidos agendados del jugador (scheduled o pending), sin importar si son pasados o futuros
                  // Excluir partidos de playoffs que aún no tienen ambos jugadores definidos
                  const myScheduled = matches
                    .filter(m =>
                      m.tournament_id === selectedTournament.id &&
                      (m.status === 'scheduled' || m.status === 'pending') &&
                      (m.home_player_id === selectedPlayer.id || m.away_player_id === selectedPlayer.id || m.created_by === selectedPlayer.id) &&
                      !(m.phase === 'finals_main' && (!m.home_player_id || !m.away_player_id))
                    )
                    .sort((a,b) =>
                      (a.date || '').localeCompare(b.date || '') ||
                      (a.time || '').localeCompare(b.time || '')
                    );

                  if (myScheduled.length === 0) return null;

                  const nameById = (id?: string | null) =>
                    (profiles.find(p => p.id === id)?.name || '').replace(/\b\w/g, c => c.toUpperCase());

                  const divName = (id?: string | null) => divisions.find(d => d.id === id)?.name || '';

                  const matchTypeLabel = (m: Match) => {
                    if (m.phase === 'finals_repechage') return 'Repechaje';
                    if (m.phase === 'finals_main' && m.knockout_round === 'SF') return 'Semifinal';
                    if (m.phase === 'finals_main' && m.knockout_round === 'F') return 'Final';
                    return 'Liga';
};

                  return (
                    <div className="bg-white rounded-xl shadow-lg p-6 mt-8">
                      <h2 className="text-2xl font-bold text-gray-800 mb-4">Partidos agendados</h2>
                      <div className="space-y-3">
                        {myScheduled.map(m => {
                          const loc = [locations.find(l => l.id === m.location_id)?.name, m.location_details]
                            .filter(Boolean).join(' - ') || 'Por definir';
                          const isMyMatch = currentUser && (
                            currentUser.id === m.home_player_id ||
                            currentUser.id === m.away_player_id ||
                            currentUser.id === m.created_by
                          );
                          const isAdminUser = currentUser?.role === 'admin';

                          return (
                            <div key={m.id} className="border border-gray-200 rounded-lg p-4">
                              <div className="flex items-start justify-between gap-2 mb-2">
                                <div>
                                  <p className="text-sm font-semibold text-gray-800">
                                    {uiName(nameById(m.home_player_id))} vs {uiName(nameById(m.away_player_id)) || '(busca rival)'}
                                  </p>
                                  <p className="text-xs text-gray-500 mt-0.5">
                                    {divName(m.division_id)} · {matchTypeLabel(m)}
                                  </p>
                                </div>
                                <span className="shrink-0 text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                                  {m.status === 'scheduled' ? 'Confirmado' : 'Pendiente'}
                                </span>
                              </div>
                              <div className="text-xs text-gray-500 space-y-0.5 mb-3">
                                <div>📅 {formatDate(new Date(m.date))}{m.time ? ` · ${m.time.slice(0,5)}` : ''}</div>
                                <div>📍 {loc}</div>
                              </div>
                              <div className="flex flex-wrap items-center gap-4 pt-1 border-t border-gray-100">
                                {(isMyMatch || isAdminUser) && (
                                  <>
                                    <button onClick={() => openEditSchedule(m)}
                                      className="text-xs text-blue-600 hover:text-blue-800 underline underline-offset-2">
                                      Editar horario
                                    </button>
                                    <button onClick={() => {
                                      const currentSets = matchSets.filter(s => s.match_id === m.id)
                                        .sort((a,b) => (a.set_number??0)-(b.set_number??0))
                                        .map(s => ({ score1: String(s.p1_games??''), score2: String(s.p2_games??'') }));
                                      setEditedMatchData({ sets: currentSets.length > 0 ? currentSets : [{score1:'',score2:''}], hadPint: false, pintsCount: '1', anecdote: '' });
                                      setEditingMatch(m);
                                    }} className="text-xs text-emerald-600 hover:text-emerald-800 underline underline-offset-2">
                                      Agregar resultado
                                    </button>
                                    <AddToCalendarButton match={m} />
                                    <button onClick={() => handleDeleteScheduledMatch(m)}
                                      className="text-xs text-red-500 hover:text-red-700 underline underline-offset-2 ml-auto">
                                      Eliminar
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>
          {renderNotifs()}
        </div>
      );
    }

    return (
      <div className="min-h-screen bg-gradient-to-br from-emerald-700 via-emerald-800 to-emerald-900">
        <header className="bg-white shadow-lg sticky top-0 z-10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowNavMenu(v => !v)}
                  className="p-3 sm:p-2 rounded-full hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0"
                  aria-label="Abrir menú"
                  title="Menú"
                >
                  <svg className="w-7 h-7 sm:w-6 sm:h-6 text-gray-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16"/>
                  </svg>
                </button>
                <img src="/ppc-logo.png" alt="PPC Logo" className="w-auto h-10 sm:h-12 md:h-14 lg:h-16 object-contain" />
                <div className="ml-2">
                  <button
                    onClick={() => {
                      if (showMatchForms) {
                        setShowMatchForms(false);
                      } else {
                        setSelectedDivision(null);
                        setSelectedPlayer(null);
                      }
                    }}
                    className="text-emerald-700 hover:text-emerald-900 font-semibold text-sm mb-0.5 flex items-center gap-1"
                  >
                    {showMatchForms ? `← Volver a ${selectedDivision.name}` : `← Volver a ${selectedTournament.name}`}
                  </button>
                  <h1 className="text-2xl sm:text-3xl font-bold text-gray-800">
                    {showMatchForms
                      ? (matchFormsTab === 'schedule' ? 'Agendar Partido' : 'Agregar Resultado')
                      : `División ${selectedDivision.name}`}
                  </h1>
                </div>
              </div>

              {currentUser && (
                <div className="flex items-center gap-2 md:gap-4">
                  <button
                    type="button"
                    onClick={goToMyPlayerProfile}
                    className="min-w-0 max-w-[58vw] md:max-w-none text-right hover:opacity-80 transition hidden sm:block"
                  >
                    <p className="truncate font-semibold text-gray-800">{uiName(currentUser.name)}</p>
                    <p className="truncate text-sm text-gray-600">
                      {currentUserLatestTournamentName}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={goToMyPlayerProfile}
                    className="rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 shrink-0"
                    aria-label="Ir a mi perfil de jugador"
                    title="Ir a mi perfil de jugador"
                  >
                    <img
                      src={avatarSrc(currentUser)}
                      onError={(e) => { (e.currentTarget as HTMLImageElement).src = '/default-avatar.png'; }}
                      alt="Profile"
                      className="h-10 w-10 rounded-full object-cover ring-1 ring-gray-200 hover:opacity-90 transition"
                    />
                  </button>
                </div>
              )}

            </div>
          </div>
        </header>
        {renderNavMenu()}

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

          {!showMatchForms && (<>
          <div className="text-center mb-8">
            {/* LOGO DE DIVISIÓN: centrado y responsive */}
            <img
              src={divisionLogoSrc(selectedDivision.name)}
              alt={`Logo ${selectedDivision.name}`}
              className="mx-auto mt-4 w-auto h-16 sm:h-20 md:h-24 lg:h-28 object-contain"
              onError={(e) => { (e.currentTarget as HTMLImageElement).src = '/ppc-logo.png'; }}
            />
            <h2 className="text-3xl font-bold text-white mb-2">División {selectedDivision.name}</h2>
            <p className="text-white text-lg opacity-90">
              {getDivisionHighlights(selectedDivision.name, selectedTournament.name)}
            </p>
          </div>
          {/* Panel fijo “Buscando rival” (oculto: ver SHOW_SEEKING_OPPONENT_PANEL en lib/constants.ts) */}
          {SHOW_SEEKING_OPPONENT_PANEL && selectedDivision && selectedTournament && (
            <div className="bg-yellow-50 border border-yellow-200 rounded-xl p-4 mb-6">
              <div className="font-semibold mb-2">Partidos buscando rival</div>
              <div className="space-y-2">
                {matches
                  .filter(m =>
                    m.tournament_id === selectedTournament.id &&
                    m.division_id === selectedDivision.id &&
                    m.status === 'pending' &&
                    !m.phase && !m.knockout_round
                  )
                  .map(m => (
                    <div key={m.id} className="flex items-center justify-between text-sm">
                      <span>
                        {tituloFechaEs(m.date)} · {m.time} · {profiles.find(p => p.id === m.created_by)?.name || 'Alguien'} · {m.location_details || locations.find(l => l.id === m.location_id)?.name || ''}
                      </span>
                      <div className="flex gap-2">
                        <button onClick={() => joinPendingMatch(m)} className="px-2 py-1 bg-emerald-600 text-white rounded">
                          Unirme
                        </button>
                        <button onClick={() => sharePendingMatch(m)} className="px-2 py-1 bg-blue-600 text-white rounded">
                          Compartir
                        </button>
                      </div>
                    </div>
                  ))}

                {matches.filter(m =>
                  m.tournament_id === selectedTournament.id &&
                  m.division_id === selectedDivision.id &&
                  m.status === 'pending' &&
                  !m.phase && !m.knockout_round
                ).length === 0 && (
                  <div className="text-gray-600 text-sm">No quedan pendientes.</div>
                )}
              </div>
            </div>
          )}

          <div className="mb-6 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => setShowAvailability(prev => !prev)}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow hover:bg-blue-700 transition"
            >
              <span>📅</span>
              <span>Ver disponibilidad de los jugadores</span>
            </button>
            <button
              type="button"
              onClick={() => { setShowMatchForms(true); setMatchFormsTab('schedule'); }}
              className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-emerald-700 shadow border border-emerald-200 hover:bg-emerald-50 transition"
            >
              <span>🎾</span>
              <span>Agendar / Resultado</span>
            </button>
          </div>

          {showAvailability && selectedDivision && selectedTournament && (
            <div className="mb-8 bg-white rounded-xl shadow-lg p-4 sm:p-6">
              <div className="mb-4">
                <h3 className="text-xl sm:text-2xl font-bold text-gray-800">
                  Disponibilidad de los jugadores
                </h3>
                <p className="text-sm text-gray-500 mt-1">
                  Jugadores activos de esta división, agrupados por día y bloque horario.
                </p>
              </div>

              {activePlayers.length === 0 ? (
                <p className="text-sm text-gray-500">No hay jugadores activos en esta división.</p>
              ) : (
                <>
                  {/* Desktop / tablet */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="min-w-full table-fixed border-separate border-spacing-0">
                      <thead>
                        <tr>
                          <th className="sticky left-0 z-20 bg-white px-3 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500 border-b border-r w-[130px]">
                            Bloque
                          </th>
                          {days.map(day => (
                            <th
                              key={day}
                              className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500 border-b min-w-[150px]"
                            >
                              {day}
                            </th>
                          ))}
                        </tr>
                      </thead>

                      <tbody>
                        {[
                          { key: 'Morning', label: 'Morning', tone: 'bg-yellow-50 text-yellow-800 border-yellow-200' },
                          { key: 'Afternoon', label: 'Afternoon', tone: 'bg-orange-50 text-orange-800 border-orange-200' },
                          { key: 'Evening', label: 'Evening', tone: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
                        ].map(block => (
                          <tr key={block.key} className="align-top">
                            <td className="sticky left-0 z-10 bg-white px-3 py-3 border-b border-r">
                              <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${block.tone}`}>
                                {block.label}
                              </span>
                            </td>

                            {days.map(day => {
                              const playersInSlot = activePlayers.filter(player => {
                                const playerAvailability = divisionAvailabilityMap[player.id] || {};
                                const slots = playerAvailability[day] || [];
                                return slots.includes(block.key);
                              });

                              return (
                                <td key={`${block.key}-${day}`} className="px-3 py-3 border-b align-top">
                                  {playersInSlot.length === 0 ? (
                                    <span className="text-xs text-gray-300">—</span>
                                  ) : (
                                    <div className="flex flex-wrap gap-1.5">
                                      {playersInSlot.map(player => (
                                        <span
                                          key={player.id}
                                          className="inline-flex items-center rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 text-xs font-medium"
                                        >
                                          {uiName(player.name)}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile */}
                  <div className="md:hidden space-y-4">
                    {days.map(day => (
                      <div key={day} className="rounded-xl border border-gray-200 p-4">
                        <h4 className="text-sm font-semibold text-gray-800 mb-3">{day}</h4>

                        <div className="space-y-3">
                          {[
                            { key: 'Morning', label: 'Morning', tone: 'bg-yellow-50 text-yellow-800 border-yellow-200' },
                            { key: 'Afternoon', label: 'Afternoon', tone: 'bg-orange-50 text-orange-800 border-orange-200' },
                            { key: 'Evening', label: 'Evening', tone: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
                          ].map(block => {
                            const playersInSlot = activePlayers.filter(player => {
                              const playerAvailability = divisionAvailabilityMap[player.id] || {};
                              const slots = playerAvailability[day] || [];
                              return slots.includes(block.key);
                            });

                            return (
                              <div key={`${day}-${block.key}`}>
                                <div className="mb-1.5">
                                  <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${block.tone}`}>
                                    {block.label}
                                  </span>
                                </div>

                                {playersInSlot.length === 0 ? (
                                  <div className="text-xs text-gray-300">—</div>
                                ) : (
                                  <div className="flex flex-wrap gap-1.5">
                                    {playersInSlot.map(player => (
                                      <span
                                        key={player.id}
                                        className="inline-flex items-center rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 text-xs font-medium"
                                      >
                                        {uiName(player.name)}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 mb-8">
            {/* Division Summary */}
            <div className="lg:col-span-1">
              <div className="bg-white rounded-xl shadow-lg p-6">
                <h3 className="text-2xl font-bold text-gray-800 mb-6">Resumen de la División</h3>
                
                <div className="space-y-4">
                  <div className="flex justify-between">
                    <span className="text-gray-600">Jugadores:</span>
                    <span className="font-bold text-blue-600">{players.length}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-600">Partidos Jugados:</span>
                    <span className="font-bold text-green-600">{playedMatches.length}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-600">Partidos Pendientes:</span>
                    <span className="font-bold text-yellow-700">{pendingMatches.length}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-600">Partidos Confirmados:</span>
                    <span className="font-bold text-green-600">{scheduledMatches.length}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-600">Total Pintas:</span>
                    <span className="font-bold text-purple-600">
                      {matches
                        .filter(m => m.division_id === selectedDivision.id)
                        .reduce((sum, match) => sum + match.player1_pints + match.player2_pints, 0)}
                    </span>
                  </div>
                </div>

                {/* Avance de partidos de la división (igual que en la vista del torneo) */}
                {divProgress && divProgress.expected > 0 && (
                  <div className="mt-6">
                    <div className="flex items-center justify-between text-xs text-gray-600 mb-1">
                      <span>Avance de partidos</span>
                      <span className="font-semibold text-gray-800">
                        {divProgress.played}/{divProgress.expected} · {divProgress.percent}%
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-gray-100 overflow-hidden" role="progressbar" aria-valuenow={divProgress.percent} aria-valuemin={0} aria-valuemax={100} aria-label="Avance de partidos">
                      <div className="h-full rounded-full bg-emerald-500 transition-all duration-500" style={{ width: `${divProgress.percent}%` }} />
                    </div>
                  </div>
                )}

                {/* Fichas de jugador: barra para todos; la lista de pendientes, solo para quien puede avisarles */}
                {divProfiles.total > 0 && (
                  <div className="mt-4">
                    <div className="flex items-center justify-between text-xs text-gray-600 mb-1" title="Cuenta como completa desde el 50% de los campos">
                      <span>Fichas de jugador completas</span>
                      <span className="font-semibold text-gray-800">
                        {divProfiles.complete}/{divProfiles.total} · {divProfiles.percent}%
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-gray-100 overflow-hidden" role="progressbar" aria-valuenow={divProfiles.percent} aria-valuemin={0} aria-valuemax={100} aria-label="Fichas completas">
                      <div className="h-full rounded-full bg-blue-500 transition-all duration-500" style={{ width: `${divProfiles.percent}%` }} />
                    </div>
                    {canSeeProfileStatus && (divProfiles.withoutCard > 0 || divProfiles.incomplete > 0) && (
                      <details className="mt-2 group">
                        <summary className="cursor-pointer select-none text-xs font-medium text-blue-700 hover:text-blue-900">
                          Ver pendientes ({divProfiles.withoutCard + divProfiles.incomplete})
                        </summary>
                        <ul className="mt-2 space-y-1">
                          {activePlayers
                            .filter(p => !divProfiles.byId[p.id]?.ok)
                            .sort((x, y) => (divProfiles.byId[x.id]?.percent ?? 0) - (divProfiles.byId[y.id]?.percent ?? 0))
                            .map(p => {
                              const st = divProfiles.byId[p.id];
                              return (
                                <li key={p.id} className="flex items-center justify-between gap-2 text-xs">
                                  <span className="truncate text-gray-700">{uiName(p.name)}</span>
                                  <span
                                    className={`shrink-0 rounded border px-1.5 py-0.5 ${st?.hasCard ? 'bg-amber-50 text-amber-800 border-amber-200' : 'bg-rose-50 text-rose-800 border-rose-200'}`}
                                    title={st?.hasCard ? `Falta: ${st.missing.join(', ')}` : 'Aún no creó su ficha'}
                                  >
                                    {st?.hasCard ? `Ficha ${st.percent}%` : 'Sin ficha'}
                                  </span>
                                </li>
                              );
                            })}
                        </ul>
                      </details>
                    )}
                  </div>
                )}

                {(() => {
                  const divCaptain = selectedDivision.captain_profile_id
                    ? profiles.find(p => p.id === selectedDivision.captain_profile_id)
                    : null;
                  return divCaptain ? (
                    <div className="mt-6 bg-emerald-50 p-4 rounded-lg">
                      <div className="text-sm text-emerald-800">Capitán</div>
                      <div className="font-semibold text-emerald-900">{uiName(divCaptain.name)}</div>
                    </div>
                  ) : null;
                })()}

                {divLeader && (
                  <div className={`${selectedDivision.captain_profile_id ? 'mt-4' : 'mt-6'} bg-yellow-50 p-4 rounded-lg`}>
                    <div className="text-sm text-yellow-800">Líder Actual</div>
                    <div className="font-semibold text-yellow-900">{divLeader.name}</div>
                    <div className="text-sm text-yellow-700">{divLeader.points} puntos</div>
                  </div>
                )}

                {divTopPintsPlayer && (
                  <div className="mt-4 bg-blue-50 p-4 rounded-lg">
                    <div className="text-sm text-blue-800">Jugador con Más Pintas</div>
                    <div className="font-semibold text-blue-900">{uiName(divTopPintsPlayer.name)}</div>
                    <div className="text-sm text-blue-700">{divTopPintsPlayer.pints} pintas</div>
                  </div>
                )}
              </div>
            </div>

            {/* Player Standings */}
            <div className="lg:col-span-2">
              <div className="bg-white rounded-xl shadow-lg overflow-hidden">
                <div className="px-6 py-4 border-b border-gray-200">
                  <h2 className="text-2xl font-bold text-gray-800">Tabla Posiciones</h2>
                  <p className="text-gray-600">Presiona sobre el nombre de un jugador para ver el historial de partidos</p>
                </div>

                {hasDivisionZones(selectedDivision) && (
                  <div className="px-6 py-4 border-b border-gray-100 bg-gray-50">
                    <div className="flex flex-wrap gap-2 text-xs font-semibold">
                      {(selectedDivision?.direct_promotion_slots ?? 0) > 0 && (
                        <span className="inline-flex items-center rounded-full bg-emerald-600 px-3 py-1 text-white">
                          Ascenso directo
                        </span>
                      )}

                      {(selectedDivision?.promotion_playoff_slots ?? 0) > 0 && (
                        <span className="inline-flex items-center rounded-full bg-emerald-200 px-3 py-1 text-emerald-950">
                          Repechaje ascenso
                        </span>
                      )}

                      {(selectedDivision?.relegation_playoff_slots ?? 0) > 0 && (
                        <span className="inline-flex items-center rounded-full bg-rose-200 px-3 py-1 text-rose-950">
                          Repechaje descenso
                        </span>
                      )}

                      {(selectedDivision?.direct_relegation_slots ?? 0) > 0 && (
                        <span className="inline-flex items-center rounded-full bg-rose-600 px-3 py-1 text-white">
                          Descenso directo
                        </span>
                      )}
                    </div>
                  </div>
                )}
                
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-2 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider w-8">💳</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Posición</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Jugador</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Puntos</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">PJ</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">DS</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">G</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">P</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">SG</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">SP</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Pintas</th>
                      </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-gray-200">
                      {rosterSorted.length > 0 ? (
                        rosterSorted.map((stats, index) => {
                          const player = players.find(p => p.id === stats.profile_id);
                          if (!player) return null;

                            const zoneClass = getStandingZone(index + 1, rosterSorted.length, selectedDivision);

                            return (
                              <tr
                                key={stats.profile_id}
                                className="cursor-pointer hover:bg-gray-50 transition"
                                onClick={() => setSelectedPlayer(player)}
                              >
                              {/* Payment status column */}
                              <td
                                className={`px-2 py-4 text-center whitespace-nowrap ${
                                  paymentMap.get(stats.profile_id) === 'pendiente' && (currentUser?.id === stats.profile_id || currentUser?.role === 'admin')
                                    ? 'cursor-pointer hover:bg-green-50 transition'
                                    : ''
                                }`}
                                onClick={(e) => {
                                  if (paymentMap.get(stats.profile_id) === 'pendiente' && (currentUser?.id === stats.profile_id || currentUser?.role === 'admin')) {
                                    e.stopPropagation();
                                    setPaymentTargetId(stats.profile_id);
                                  }
                                }}
                              >
                                <div className="flex flex-col items-center gap-1">
                                  <PaymentStatusIcon status={paymentMap.get(stats.profile_id)} />
                                  {paymentMap.get(stats.profile_id) === 'pendiente' && (currentUser?.id === stats.profile_id || currentUser?.role === 'admin') && (
                                    <span className="text-xs bg-green-100 text-green-700 px-1.5 py-0.5 rounded-full font-semibold whitespace-nowrap cursor-pointer hover:bg-green-200 transition">
                                      Confirmar
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="px-6 py-4 whitespace-nowrap font-bold text-gray-900">
                                <div className="flex items-center">
                                  <span className={`flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold ${
                                    index === 0 ? 'bg-yellow-400 text-yellow-900' :
                                    index === 1 ? 'bg-gray-300 text-gray-800' :
                                    index === 2 ? 'bg-orange-300 text-orange-900' :
                                    'bg-gray-100 text-gray-800'
                                  }`}>
                                    {index + 1}
                                  </span>
                                </div>
                              </td>
                              <td className={`px-6 py-4 whitespace-nowrap rounded-l-xl rounded-r-xl ${zoneClass}`}>
                                <div className="flex items-center">
                                  <div className="flex-shrink-0 h-10 w-10">
                                    <img
                                      className={`h-10 w-10 rounded-full object-cover ring-1 ring-gray-200 ${stats.isRetired ? 'opacity-70 grayscale' : ''}`}
                                      src={player.avatar_url || '/default-avatar.png'}
                                      alt=""
                                    />
                                  </div>
                                  <div className="ml-4">
                                    <div className="flex items-center gap-2">
                                      <div className="text-sm font-medium text-gray-900 hover:text-green-700 cursor-pointer">
                                        {uiName(player.name)}
                                      </div>
                                      {stats.isRetired && (
                                        <span className="text-xs bg-gray-200 text-gray-600 px-1.5 py-0.5 rounded">
                                          Retirado
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td className="px-6 py-4 whitespace-nowrap font-bold text-gray-900">{stats.points}</td>
                              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{stats.wins + stats.losses}</td>
                              <td className="px-6 py-4 whitespace-nowrap text-sm font-bold text-gray-900">{stats.set_diff}</td>
                              <td className="px-6 py-4 whitespace-nowrap text-sm text-green-600 font-medium">{stats.wins}</td>
                              <td className="px-6 py-4 whitespace-nowrap text-sm text-red-600 font-medium">{stats.losses}</td>
                              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">{stats.sets_won}</td>
                              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">{stats.sets_lost}</td>
                              <td className="px-6 py-4 whitespace-nowrap">
                                <div className="flex items-center">
                                  <span className="text-lg">🍻</span>
                                  <span className="ml-1 text-sm font-medium">{stats.pints}</span>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      ) : (
                        <tr>
                          <td colSpan={11} className="px-6 py-4 text-center text-gray-500">
                            Aún no hay jugadores en esta división
                          </td>
                        </tr>
                      )}

                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
          </>)}

          {/* Payment confirmation modal */}
          <PaymentModal
            isOpen={paymentTargetId !== null}
            onConfirm={handleConfirmPayment}
            onCancel={() => setPaymentTargetId(null)}
            isSubmitting={reporting}
            error={reportError}
          />

          {/* Create Match Section — shown as independent view */}
          {showMatchForms && selectedDivision && (
          <div className="mb-8">
            {/* Sub-tabs (segmented control exagerado: imposible no notar cuál está activo) */}
            <div className="flex w-full sm:w-auto items-center gap-2 mb-6 p-2 bg-gray-100 rounded-2xl border border-gray-200 shadow-inner">
                <button
                  type="button"
                  onClick={() => setMatchFormsTab('schedule')}
                  aria-pressed={matchFormsTab === 'schedule'}
                  className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-2 rounded-xl transition-all duration-200 ease-out ${
                    matchFormsTab === 'schedule'
                      ? 'px-6 py-3.5 bg-gradient-to-br from-sky-500 to-blue-600 text-white font-extrabold text-base shadow-lg shadow-blue-500/40 ring-2 ring-white scale-105 -translate-y-0.5'
                      : 'px-4 py-2.5 bg-transparent text-gray-400 font-medium text-sm opacity-60 scale-95 hover:opacity-100'
                  }`}
                >
                  <span className="text-lg">📅</span>
                  <span>Agendar{matchFormsTab === 'schedule' ? ' Partido' : ''}</span>
                  {matchFormsTab === 'schedule' && <span className="ml-0.5 flex items-center justify-center w-5 h-5 rounded-full bg-white/25 text-xs font-black">✓</span>}
                </button>
                <button
                  type="button"
                  onClick={() => setMatchFormsTab('result')}
                  aria-pressed={matchFormsTab === 'result'}
                  className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-2 rounded-xl transition-all duration-200 ease-out ${
                    matchFormsTab === 'result'
                      ? 'px-6 py-3.5 bg-gradient-to-br from-emerald-500 to-green-600 text-white font-extrabold text-base shadow-lg shadow-emerald-500/40 ring-2 ring-white scale-105 -translate-y-0.5'
                      : 'px-4 py-2.5 bg-transparent text-gray-400 font-medium text-sm opacity-60 scale-95 hover:opacity-100'
                  }`}
                >
                  <span className="text-lg">✏️</span>
                  <span>{matchFormsTab === 'result' ? 'Agregar ' : ''}Resultado</span>
                  {matchFormsTab === 'result' && <span className="ml-0.5 flex items-center justify-center w-5 h-5 rounded-full bg-white/25 text-xs font-black">✓</span>}
                </button>
            </div>

            {/* Agregar Resultado form */}
            {matchFormsTab === 'result' && (
            <div id="add-result-form" className="bg-white rounded-xl shadow-lg p-6 max-w-2xl mx-auto">
              <h3 className="text-2xl font-bold text-gray-800 mb-6">Agregar Resultado del Partido</h3>
              <form onSubmit={handleAddMatch} className="space-y-4">

                {/* Toggle amistoso */}
                <div className="flex items-center gap-3 p-3 bg-blue-50 border border-blue-200 rounded-lg">
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={friendlyMode}
                      onChange={(e) => {
                        setFriendlyMode(e.target.checked);
                        setCrossDivisionSearch('');
                        setNewMatch(prev => ({ ...prev, player2: '' }));
                      }}
                      className="sr-only peer"
                    />
                    <div className="w-9 h-5 bg-gray-300 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-blue-400 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-blue-600"></div>
                  </label>
                  <span className="text-sm font-medium text-blue-800">
                    {'\u{1F91D}'} Partido amistoso <span className="text-xs text-blue-600 font-normal">(no cuenta para la tabla)</span>
                  </span>
                </div>

                {/* Cross-division toggle for calibrations or friendly */}
                {(isCalibrationTournament || friendlyMode) && (
                  <div className="flex items-center gap-3 p-3 bg-purple-50 border border-purple-200 rounded-lg">
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        id="crossDivResult"
                        checked={crossDivisionMode || friendlyMode}
                        onChange={(e) => {
                          if (!friendlyMode) {
                            setCrossDivisionMode(e.target.checked);
                          }
                          setCrossDivisionSearch('');
                          setNewMatch(prev => ({ ...prev, player2: '' }));
                        }}
                        disabled={friendlyMode}
                        className="sr-only peer"
                      />
                      <div className="w-9 h-5 bg-gray-300 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-purple-400 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-purple-600"></div>
                    </label>
                    <span className="text-sm font-medium text-purple-800">
                      {'\u{1F500}'} Jugar con jugador de otra divisi{'\u00F3'}n
                    </span>
                  </div>
                )}

                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">Jugador 1</label>
                    <select
                      value={newMatch.player1}
                      onChange={(e) => setNewMatch({...newMatch, player1: e.target.value, player2: ''})}
                      className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                      required
                    >
                      <option value="">Seleccionar Jugador</option>
                      {[...players].sort((a, b) => (a.name || '').localeCompare(b.name || '', 'es')).map(player => (
                        <option key={player.id} value={player.id}>{uiName(player.name)}</option>
                      ))}
                    </select>
                  </div>
                  
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">Jugador 2</label>
                    {(crossDivisionMode && isCalibrationTournament) || friendlyMode ? (
                      <div className="relative">
                        <div className="relative">
                          <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <circle cx="11" cy="11" r="8"/><path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35"/>
                          </svg>
                          <input
                            type="text"
                            placeholder="Buscar jugador por nombre..."
                            value={crossDivisionSearch}
                            onChange={(e) => setCrossDivisionSearch(e.target.value)}
                            className="w-full pl-9 pr-8 py-3 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-purple-400 focus:border-transparent"
                          />
                          {crossDivisionSearch && (
                            <button type="button" onClick={() => setCrossDivisionSearch('')}
                              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-600">
                              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
                            </button>
                          )}
                        </div>
                        {/* Selected player badge */}
                        {newMatch.player2 && (() => {
                          const selected = p2Pool.find(p => p.id === newMatch.player2);
                          if (!selected) return null;
                          const isLocal = activePlayers.some(ap => ap.id === selected.id);
                          const divName = isLocal ? selectedDivision.name : (() => {
                            const reg = registrations.find(r =>
                              (r.profile_id === selected.id) &&
                              tournaments.some(t => t.id === r.tournament_id && t.status === 'active' && t.format !== 'knockout' && !isCalibrationTournamentByName(t.name))
                            );
                            return reg ? (divisions.find(d => d.id === reg.division_id)?.name || '') : '';
                          })();
                          return (
                            <div className="mt-2 flex items-center gap-2 px-3 py-2 bg-purple-50 border border-purple-200 rounded-lg">
                              <img src={selected.avatar_url || '/default-avatar.png'} alt="" className="w-8 h-8 rounded-full object-cover ring-1 ring-purple-200" />
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-medium text-gray-800 truncate">{uiName(selected.name)}</p>
                                {divName && <p className="text-xs text-purple-600">{divName}</p>}
                              </div>
                              <button type="button" onClick={() => setNewMatch(prev => ({ ...prev, player2: '' }))}
                                className="text-gray-500 hover:text-red-500 shrink-0">
                                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
                              </button>
                            </div>
                          );
                        })()}
                        {/* Search results */}
                        {crossDivisionSearch.trim().length >= 2 && !newMatch.player2 && (() => {
                          const q = crossDivisionSearch.trim().toLowerCase();
                          const results = p2Pool
                            .filter(p => p.id !== newMatch.player1 && (p.name?.toLowerCase().includes(q)))
                            .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'es'))
                            .slice(0, 8);

                          const getResultDivName = (playerId: string): string => {
                            if (activePlayers.some(ap => ap.id === playerId)) return selectedDivision.name;
                            const reg = registrations
                              .filter(r => r.profile_id === playerId || r.historic_player_id === playerId)
                              .find(r => {
                                const t = tournaments.find(tt => tt.id === r.tournament_id);
                                return t && t.status === 'active' && t.format !== 'knockout' && !isCalibrationTournamentByName(t.name);
                              });
                            return reg ? (divisions.find(d => d.id === reg.division_id)?.name || '') : '';
                          };

                          return (
                            <div className="mt-1 border border-gray-200 rounded-lg bg-white shadow-lg max-h-60 overflow-y-auto">
                              {results.length > 0 ? results.map(player => {
                                const divName = getResultDivName(player.id);
                                return (
                                  <button key={player.id} type="button"
                                    onClick={() => { setNewMatch(prev => ({ ...prev, player2: player.id })); setCrossDivisionSearch(''); }}
                                    className="w-full flex items-center gap-2.5 px-3 py-2.5 hover:bg-gray-50 transition text-left border-b border-gray-100 last:border-b-0">
                                    <img src={player.avatar_url || '/default-avatar.png'} alt="" className="w-8 h-8 rounded-full object-cover shrink-0 ring-1 ring-gray-200" />
                                    <div className="min-w-0">
                                      <p className="text-sm font-medium text-gray-800 truncate">{uiName(player.name)}</p>
                                      {divName && <p className="text-xs text-gray-500">{divName}</p>}
                                    </div>
                                  </button>
                                );
                              }) : (
                                <p className="text-gray-500 text-sm px-3 py-3">Sin resultados</p>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    ) : (
                      <select
                        value={newMatch.player2}
                        onChange={(e) => setNewMatch({...newMatch, player2: e.target.value})}
                        className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                        required
                        disabled={!newMatch.player1}
                      >
                        <option value="">Seleccionar Jugador</option>
                        {players
                          .filter(p => p.id !== newMatch.player1)
                          .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'es'))
                          .map(player => (
                            <option key={player.id} value={player.id}>{uiName(player.name)}</option>
                          ))
                        }
                      </select>
                    )}
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Lugar (Parte de Londres)</label>
                  <select
                    value={newMatch.location}
                    onChange={(e) => setNewMatch({ ...newMatch, location: e.target.value })}
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg"
                    required
                  >
                    <option value="">Selecciona una zona</option>
                    {locations.map(loc => (
                      <option key={loc.id} value={loc.name}>{loc.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Nombre del Club/Lugar</label>
                  <input
                    type="text"
                    placeholder="E.g., Parliament Hill, Court 3"
                    value={newMatch.location_details || ''}
                    onChange={(e) => setNewMatch({ ...newMatch, location_details: e.target.value })}
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg"
                    required
                  />
                </div>               
                <div className="border rounded-lg p-4">
                  <div className="flex justify-between items-center mb-4">
                    <h4 className="font-semibold text-gray-800">Sets del Partido</h4>
                    <div className="space-x-2">
                      <button
                        type="button"
                        onClick={addSet}
                        className="bg-emerald-600 text-white px-3 py-1 rounded text-sm hover:bg-emerald-700"
                      >
                        Agregar Set
                      </button>
                    </div>
                  </div>
                  
                  {newMatch.sets.map((set, index) => (
                    <div key={index} className="flex items-center space-x-4 mb-3 last:mb-0">
                      <span className="text-sm font-medium text-gray-700 w-8">Set {index + 1}</span>
                      <input
                        type="number"
                        value={set.score1}
                        onChange={(e) => updateSetScore(index, 'score1', e.target.value)}
                        placeholder="0"
                        className="w-16 px-3 py-2 border border-gray-300 rounded text-center"
                        min="0"
                        required={index === 0}
                      />
                      <span className="text-gray-500">-</span>
                      <input
                        type="number"
                        value={set.score2}
                        onChange={(e) => updateSetScore(index, 'score2', e.target.value)}
                        placeholder="0"
                        className="w-16 px-3 py-2 border border-gray-300 rounded text-center"
                        min="0"
                        required={index === 0}
                      />
                      {newMatch.sets.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeSet(index)}
                          className="text-red-600 hover:text-red-800 ml-2"
                        >
                          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                          </svg>
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                
                <div className="space-y-3">
                  <div className="flex items-center">
                    <input
                      type="checkbox"
                      id="hadPint"
                      checked={newMatch.hadPint}
                      onChange={(e) => setNewMatch({...newMatch, hadPint: e.target.checked})}
                      className="w-4 h-4 text-emerald-600 border-gray-300 rounded focus:ring-emerald-500"
                    />
                    <label htmlFor="hadPint" className="ml-2 text-sm text-gray-700">
                      Se tomaron una Pinta post?
                    </label>
                  </div>
                  
                  {newMatch.hadPint && (
                    <div className="ml-6 space-y-2">
                      <label className="block text-sm font-medium text-gray-700">
                        Cuántas se tomaron cada uno (en promedio)?
                      </label>
                      <div className="flex items-center">
                        <input
                          type="number"
                          min="1"
                          max="10"
                          value={newMatch.pintsCount}
                          onChange={(e) => setNewMatch({...newMatch, pintsCount: parseInt(e.target.value)})}
                          className="w-20 px-3 py-2 border border-gray-300 rounded text-center"
                        />
                        <span className="ml-2 text-gray-600">pintas</span>
                      </div>
                      <p className="text-xs text-gray-500">Ingresa el número promedio de pintas que cada jugador tomó</p>
                    </div>
                  )}
                </div>
                
                {/* Anécdota del partido */}
                <label className="block text-sm font-medium text-gray-700 mt-4">
                  Anécdota (opcional, máx. 50 palabras)
                </label>
                <textarea
                  value={editedMatchData.anecdote ?? ''}
                  onChange={(e) => {
                    let text = e.target.value ?? '';

                    // Separar por espacios, contar palabras, pero sin eliminar los espacios del texto
                    const words = text.trim().split(/\s+/);
                    if (words.length > 50) {
                      // Cortar al número 50, pero manteniendo el resto del texto con espacios normales
                      text = words.slice(0, 50).join(' ');
                    }

                    setEditedMatchData(prev => ({ ...prev, anecdote: text }));
                  }}
                  rows={3}
                  placeholder="Ej: se definió en tiebreak del 2° set..."
                  className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-green-500 focus:ring-emerald-500"
                />
                <p className="text-xs text-gray-500 mt-1">
                  {((editedMatchData.anecdote || '').trim().split(/\s+/).filter(Boolean).length)} / 50 palabras
                </p>
                
                <button
                  type="submit"
                  className="w-full bg-emerald-600 text-white py-3 rounded-lg font-semibold hover:bg-emerald-700 transition duration-200"
                >
                  Agregar Resultado del Partido
                </button>
              </form>
            </div>
            )}

            {/* Schedule Match */}
            {matchFormsTab === 'schedule' && (
            <div ref={scheduleFormRef} id="schedule-match-form" className="bg-white rounded-xl shadow-lg p-6 max-w-2xl mx-auto">
              <h3 className="text-2xl font-bold text-gray-800 mb-6">Programar un Partido</h3>
              <form onSubmit={handleScheduleMatch} className="space-y-4">
                {/* Toggle amistoso */}
                <div className="flex items-center gap-3 p-3 bg-blue-50 border border-blue-200 rounded-lg">
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={friendlyMode}
                      onChange={(e) => {
                        setFriendlyMode(e.target.checked);
                        setCrossDivisionSearch('');
                        setNewMatch(prev => ({ ...prev, player2: '' }));
                      }}
                      className="sr-only peer"
                    />
                    <div className="w-9 h-5 bg-gray-300 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-blue-400 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-blue-600"></div>
                  </label>
                  <span className="text-sm font-medium text-blue-800">
                    {'\u{1F91D}'} Partido amistoso <span className="text-xs text-blue-600 font-normal">(no cuenta para la tabla)</span>
                  </span>
                </div>

                {/* Toggle cross-division (solo visible en calibraciones o amistosos) */}
                {(isCalibrationTournament || friendlyMode) && (
                  <div className="flex items-center gap-3 p-3 bg-purple-50 border border-purple-200 rounded-lg">
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={crossDivisionMode || friendlyMode}
                        onChange={(e) => {
                          if (!friendlyMode) {
                            setCrossDivisionMode(e.target.checked);
                          }
                          setCrossDivisionSearch('');
                          setNewMatch(prev => ({ ...prev, player2: '' }));
                        }}
                        disabled={friendlyMode}
                        className="sr-only peer"
                      />
                      <div className="w-9 h-5 bg-gray-300 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-purple-400 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-purple-600"></div>
                    </label>
                    <span className="text-sm font-medium text-purple-800">
                      {'\u{1F500}'} Jugar con jugador de otra divisi{'\u00F3'}n
                    </span>
                  </div>
                )}

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Jugador 1</label>
                  {/* Jugador 1 */}
                  <select
                    value={newMatch.player1}
                    onChange={(e) => setNewMatch({ ...newMatch, player1: e.target.value, player2: '' })}
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                    required
                  >
                    <option value="">Seleccionar jugador</option>
                    {[...eligibleP1Options].sort((a, b) => (a.name || '').localeCompare(b.name || '', 'es')).map((player) => (
                      <option key={player.id} value={player.id}>{uiName(player.name)}</option>
                    ))}
                  </select>
                </div>
                
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Jugador 2 (Opcional)</label>
                  {/* En cross-division o amistoso: buscador estilo NavPlayerSearch */}
                  {(crossDivisionMode && isCalibrationTournament) || friendlyMode ? (
                    <div className="relative">
                      <div className="relative">
                        <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <circle cx="11" cy="11" r="8"/><path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35"/>
                        </svg>
                        <input
                          type="text"
                          placeholder="Buscar jugador por nombre..."
                          value={crossDivisionSearch}
                          onChange={(e) => setCrossDivisionSearch(e.target.value)}
                          className="w-full pl-9 pr-8 py-3 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-purple-400 focus:border-transparent"
                        />
                        {crossDivisionSearch && (
                          <button
                            type="button"
                            onClick={() => setCrossDivisionSearch('')}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-600"
                          >
                            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/>
                            </svg>
                          </button>
                        )}
                      </div>
                      {/* Jugador seleccionado */}
                      {newMatch.player2 && newMatch.player2 !== PENDING_ID && (() => {
                        const selected = p2Pool.find(p => p.id === newMatch.player2);
                        if (!selected) return null;
                        // Obtener división de liga activa (no cup, no calibraciones)
                        const reg = registrations
                          .filter(r => {
                            if (r.profile_id !== selected.id && r.historic_player_id !== selected.id) return false;
                            const t = tournaments.find(tt => tt.id === r.tournament_id);
                            if (!t) return false;
                            if (t.format === 'knockout') return false;
                            if (isCalibrationTournamentByName(t.name)) return false;
                            return t.status === 'active';
                          })
                          .sort((a, b) => {
                            const ta = tournaments.find(tt => tt.id === a.tournament_id);
                            const tb = tournaments.find(tt => tt.id === b.tournament_id);
                            return (ta?.sort_order ?? 0) - (tb?.sort_order ?? 0);
                          })[0];
                        const divName = activePlayers.some(ap => ap.id === selected.id)
                          ? selectedDivision.name
                          : reg ? (divisions.find(d => d.id === reg.division_id)?.name || '') : '';
                        return (
                          <div className="mt-2 flex items-center gap-2 px-3 py-2 bg-purple-50 border border-purple-200 rounded-lg">
                            <img
                              src={selected.avatar_url || '/default-avatar.png'}
                              onError={e => { (e.currentTarget as HTMLImageElement).src = '/default-avatar.png'; }}
                              alt=""
                              className="w-8 h-8 rounded-full object-cover ring-1 ring-purple-200"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-medium text-gray-800 truncate">{uiName(selected.name)}</p>
                              {divName && <p className="text-xs text-purple-600 truncate">{divName}</p>}
                            </div>
                            <button
                              type="button"
                              onClick={() => setNewMatch(prev => ({ ...prev, player2: '' }))}
                              className="text-gray-500 hover:text-red-500 shrink-0"
                            >
                              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/>
                              </svg>
                            </button>
                          </div>
                        );
                      })()}
                      {/* Resultados de búsqueda */}
                      {crossDivisionSearch.trim().length >= 2 && !newMatch.player2 && (() => {
                        const q = crossDivisionSearch.trim().toLowerCase();
                        const results = p2Pool
                          .filter(p =>
                            p.id !== newMatch.player1 &&
                            (p.name?.toLowerCase().includes(q) || (p as any).nickname?.toLowerCase().includes(q))
                          )
                          .slice(0, 8);

                        // Helper: obtener la división de liga activa más relevante de un jugador
                        const getPlayerLeagueDivision = (playerId: string): string => {
                          if (activePlayers.some(ap => ap.id === playerId)) return selectedDivision.name;
                          const reg = registrations
                            .filter(r => {
                              if (r.profile_id !== playerId && r.historic_player_id !== playerId) return false;
                              const t = tournaments.find(tt => tt.id === r.tournament_id);
                              if (!t) return false;
                              if (t.format === 'knockout') return false;
                              if (isCalibrationTournamentByName(t.name)) return false;
                              return t.status === 'active';
                            })
                            .sort((a, b) => {
                              const ta = tournaments.find(tt => tt.id === a.tournament_id);
                              const tb = tournaments.find(tt => tt.id === b.tournament_id);
                              return (ta?.sort_order ?? 0) - (tb?.sort_order ?? 0);
                            })[0];
                          if (!reg) return '';
                          return divisions.find(d => d.id === reg.division_id)?.name || '';
                        };

                        return (
                          <div className="mt-1 border border-gray-200 rounded-lg bg-white shadow-lg max-h-60 overflow-y-auto">
                            {results.length > 0 ? results.map(player => {
                              const isFromCurrentDiv = activePlayers.some(ap => ap.id === player.id);
                              const divName = getPlayerLeagueDivision(player.id);
                              return (
                                <button
                                  key={player.id}
                                  type="button"
                                  onClick={() => {
                                    setNewMatch(prev => ({ ...prev, player2: player.id }));
                                    setCrossDivisionSearch('');
                                  }}
                                  className="w-full flex items-center gap-2.5 px-3 py-2.5 hover:bg-gray-50 transition text-left border-b border-gray-100 last:border-b-0"
                                >
                                  <img
                                    src={player.avatar_url || '/default-avatar.png'}
                                    onError={e => { (e.currentTarget as HTMLImageElement).src = '/default-avatar.png'; }}
                                    alt=""
                                    className="w-8 h-8 rounded-full object-cover shrink-0 ring-1 ring-gray-200"
                                  />
                                  <div className="min-w-0">
                                    <p className="text-sm font-medium text-gray-800 truncate">{uiName(player.name)}</p>
                                    <p className="text-xs text-gray-500 truncate">{divName}</p>
                                  </div>
                                </button>
                              );
                            }) : (
                              <p className="text-gray-500 text-sm px-3 py-3">Sin resultados para "{crossDivisionSearch.trim()}"</p>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  ) : (
                    <select
                      value={newMatch.player2 ?? PENDING_ID}
                      onChange={(e) => setNewMatch({ ...newMatch, player2: e.target.value })}
                      className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                      disabled={!newMatch.player1}
                    >
                      <option value={PENDING_ID}>— Rival pendiente (publicar aviso) —</option>
                      {[...eligibleP2Options].sort((a, b) => (a.name || '').localeCompare(b.name || '', 'es')).map((player) => (
                        <option key={player.id} value={player.id}>{uiName(player.name)}</option>
                      ))}
                    </select>
                  )}
                </div>
                {/* Lugar (opcional) */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Lugar</label>
                  <select
                    value={newMatch.location}
                    onChange={(e) => setNewMatch({ ...newMatch, location: e.target.value })}
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                  >
                    <option value="">(Opcional) Zona</option>
                    {locations.map(loc => (
                      <option key={loc.id} value={loc.name}>{loc.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Club / Cancha (Opcional)</label>
                  <input
                    type="text"
                    placeholder="E.g., Parliament Hill, Court 3"
                    value={newMatch.location_details || ''}
                    onChange={(e) => setNewMatch({ ...newMatch, location_details: e.target.value })}
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg"
                  />
                </div>
                {/* Fecha (obligatoria) */}   
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">Fecha</label>
                    <input
                      type="date"
                      lang="es-CL"
                      value={newMatch.date}
                      onChange={(e) => setNewMatch({...newMatch, date: e.target.value})}
                      className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                      required
                    />
                  </div>
                  <div>
                    {/* Horario (opcional) */}
                    <label className="block text-sm font-medium text-gray-700 mb-2">Horario (Opcional)</label>
                    <select
                      value={newMatch.time}
                      onChange={(e) => setNewMatch({...newMatch, time: e.target.value})}
                      className="w-full px-4 py-3 border border-gray-300 rounded-lg"
                    >
                      <option value="">Elegir</option>
                      {timeOptions.map(time => (
                        <option key={time} value={time}>{time}</option>
                      ))}
                    </select>
                  </div>
                </div>
                
                <button
                  type="submit"
                  className="w-full bg-emerald-600 text-white py-3 rounded-lg font-semibold hover:bg-emerald-700 transition duration-200"
                >
                  Programar
                </button>
              </form>
            </div>
            )}
          </div>
          )}

          {/* Pending Matches */}
          {!showMatchForms && pendingMatches.length > 0 && (
            <div className="bg-white rounded-xl shadow-lg p-6 mb-8">
              <h3 className="text-2xl font-bold text-gray-800 mb-6">Partidos Pendientes</h3>
              <p className="text-gray-600 mb-4">These matches are waiting for a second player to join. Click "Join Match" to participate.</p>
              
              <div className="space-y-4">
                {pendingMatches.map(match => {
                  const player1 = getAnyPlayerById(getMatchHomeId(match));
                  
                  return (
                    <div key={match.id} className="border rounded-lg p-4">
                      <div className="flex justify-between items-start mb-2">
                        <div>
                          <h4 className="font-semibold text-gray-800">{uiName(player1?.name)} is looking for a match</h4>
                          <p className="text-sm text-gray-600">{selectedDivision.name}</p>
                        </div>
                        <div className="text-right">
                          <div className="text-sm font-semibold text-blue-600">
                            {formatDateLocal(match.date)}
                          </div>
                          <div className="text-sm text-gray-600">{match.time}</div>
                        </div>
                      </div>
                      <div className="text-sm text-gray-600">
                        <span className="font-medium">Location: </span> 
                        {
                          [
                            locations.find(l => l.id === match.location_id)?.name,
                            match.location_details
                          ].filter(Boolean).join(' - ') || 'TBD'
                        }
                      </div>
                      {currentUser?.id !== match.home_player_id && (
                        <button 
                          type="button"
                          className="mt-2 w-full bg-emerald-600 text-white py-2 rounded-lg hover:bg-emerald-700 transition duration-200 text-sm"
                          onClick={async () => {
                            if (!currentUser?.id) {
                              alert('Debes iniciar sesión.');
                              return;
                            }
                            try {
                              setLoading(true);
                              const { data, error } = await supabase
                                .from('matches')
                                .update({
                                  away_player_id: currentUser.id,
                                  status: 'scheduled'
                                })
                                .eq('id', match.id)
                                .select()
                                .single();
                              if (error) throw error;

                              // refresca desde DB para que todos lo vean
                              await loadInitialData(session?.user.id);

                              alert(`You have joined ${uiName(player1?.name)}'s match! The match is now confirmed.`);
                            } catch (e:any) {
                              console.error('join match error', e);
                              alert(`Error joining match: ${e.message}`);
                            } finally {
                              setLoading(false);
                            }
                          }}

                        >
                          Unirse al Partido
                        </button>
                      )}
                      {/* Cancelar Partido */}
                      {currentUser?.id === match.created_by && (
                        <button 
                          type="button"
                          className="mt-2 w-full bg-red-600 text-white py-2 rounded-lg hover:bg-red-700 transition duration-200 text-sm"
                          onClick={async () => {
                            if (window.confirm('Are you sure you want to cancel this pending match?')) {
                              try {
                                setLoading(true);
                                const { error } = await supabase
                                  .from('matches')
                                  .delete()
                                  .eq('id', match.id);
                                
                                if (error) throw error;
                                
                                // Recargamos los datos para que el partido eliminado desaparezca de la lista
                                await fetchData(session?.user.id);
                                alert('Partido pendiente cancelado.');

                              } catch (e:any) {
                                alert(`Error al cancelar el partido: ${e.message}`);
                              } finally {
                                setLoading(false);
                              }
                            }
                          }}
                        >
                          Cancel Match
                        </button>
                      )}                      
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* All Upcoming Matches Section - Now at the bottom of the page */}
          {!showMatchForms && (
          <div className="bg-white rounded-xl shadow-lg p-6">
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-2xl font-bold text-gray-800">Todos los Partidos Programados</h3>
              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  onClick={copyTableToClipboard}
                  className="grid place-items-center w-11 h-11 rounded-xl bg-gray-600 text-white hover:bg-emerald-700 active:scale-[.98] transition"
                  aria-label="Copiar"
                  title="Copiar"
                >
                  <img src="/copy.svg" alt="" className="w-6 h-6" />
                </button>
                {/* WhatsApp (icono solo) */}
                <button
                  type="button"
                  onClick={shareAllScheduledMatches}
                  className="grid place-items-center w-11 h-11 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 active:scale-[.98] transition"
                  aria-label="Compartir por WhatsApp"
                  title="Compartir por WhatsApp"
                >
                  {/* Logo WhatsApp */}
                  <img src="/whatsapp.svg" alt="" className="w-6 h-6" /> 
                </button>
              </div>
            </div>
            
            {/* Division-only table */}
            {scheduledMatches.filter(m => isTodayOrFuture(m.date)).length > 0 ? (
              <>
                {/* Desktop */}
                <div className="hidden sm:block overflow-x-auto">
                  <table className="w-full">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Fecha</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Jugadores</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Hora</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Ubicación</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-gray-200">
                      {scheduledMatches
                        .filter(m => isTodayOrFuture(m.date))
                        .sort((a,b) => parseYMDLocal(a.date).getTime() - parseYMDLocal(b.date).getTime())
                        .map(m => {
                          const p1 = profiles.find(p => p.id === m.home_player_id);
                          const p2 = profiles.find(p => p.id === m.away_player_id);
                          const locationName = [locations.find(l => l.id === m.location_id)?.name, m.location_details].filter(Boolean).join(' - ') || 'TBD';
                          const isMyMatch = currentUser && (
                            currentUser.role === 'admin' ||
                            currentUser.id === m.home_player_id ||
                            currentUser.id === m.away_player_id
                          );
                          return (
                            <tr key={m.id} className="hover:bg-gray-50">
                              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">{formatDateLocal(m.date)}</td>
                              <td className="px-6 py-4 text-sm text-gray-900">{uiName(p1?.name)} vs {uiName(p2?.name)}</td>
                              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">{m.time && m.time.slice(0,5)}</td>
                              <td className="px-6 py-4 text-sm text-gray-900">{locationName}</td>
                              <td className="px-6 py-4 whitespace-nowrap text-sm">
                                <div className="flex flex-col gap-1">
                                  {canEditSchedule(m) && (
                                    <div className="flex gap-3">
                                      <button onClick={() => openEditSchedule(m)} className="text-blue-600 hover:text-blue-800 underline">Editar</button>
                                      <button onClick={() => handleDeleteScheduledMatch(m)} className="text-red-600 hover:text-red-800 underline">Borrar</button>
                                    </div>
                                  )}
                                  {/* 🎾 Iniciar marcador en vivo */}
                                  {(m.status === 'pending' || m.status === 'scheduled') &&
                                    isEditor(currentUser?.id, m.home_player_id, m.away_player_id, currentUser?.role, []) && (
                                    <button
                                      onClick={() => { window.location.hash = `live/match/${m.id}`; }}
                                      className="text-sm font-semibold text-emerald-600 hover:text-emerald-800 underline"
                                    >
                                      🎾 Iniciar en vivo
                                    </button>
                                  )}
                                  {isMyMatch && <AddToCalendarButton match={m} />}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile */}
                <div className="sm:hidden space-y-3">
                  {scheduledMatches
                    .filter(m => isTodayOrFuture(m.date))
                    .sort((a,b) => parseYMDLocal(a.date).getTime() - parseYMDLocal(b.date).getTime())
                    .map(m => {
                      const p1 = profiles.find(p => p.id === m.home_player_id);
                      const p2 = profiles.find(p => p.id === m.away_player_id);
                      const locationName = [locations.find(l => l.id === m.location_id)?.name, m.location_details].filter(Boolean).join(' - ') || 'Por definir';
                      const isMyMatch = currentUser && (
                        currentUser.role === 'admin' ||
                        currentUser.id === m.home_player_id ||
                        currentUser.id === m.away_player_id
                      );
                      return (
                        <div key={m.id} className="border border-gray-200 rounded-lg p-4">
                          <p className="text-sm font-semibold text-gray-800 mb-1">{uiName(p1?.name)} vs {uiName(p2?.name)}</p>
                          <div className="text-xs text-gray-500 space-y-0.5 mb-3">
                            <div>📅 {formatDateLocal(m.date)}{m.time ? ` · ${m.time.slice(0,5)}` : ''}</div>
                            <div>📍 {locationName}</div>
                          </div>
                          <div className="flex flex-wrap items-center gap-4 pt-1 border-t border-gray-100">
                            {canEditSchedule(m) && (
                              <>
                                <button onClick={() => openEditSchedule(m)} className="text-xs text-blue-600 hover:text-blue-800 underline underline-offset-2">Editar horario</button>
                                <button onClick={() => handleDeleteScheduledMatch(m)} className="text-xs text-red-500 hover:text-red-700 underline underline-offset-2 ml-auto">Borrar</button>
                              </>
                            )}
                            {/* 🎾 Iniciar marcador en vivo */}
                            {(m.status === 'pending' || m.status === 'scheduled') &&
                              isEditor(currentUser?.id, m.home_player_id, m.away_player_id, currentUser?.role, []) && (
                              <button
                                onClick={() => { window.location.hash = `live/match/${m.id}`; }}
                                className="text-xs font-semibold text-emerald-600 hover:text-emerald-800 underline underline-offset-2"
                              >
                                🎾 Iniciar en vivo
                              </button>
                            )}
                            {isMyMatch && <AddToCalendarButton match={m} />}
                          </div>
                        </div>
                      );
                    })}
                </div>
              </>
            ) : (
              <div className="text-center py-8 text-gray-500">No hay partidos programados para esta división</div>
            )}


          </div>
          )}
        </div>
        {renderNotifs()}
      </div>
    );
  }

  return null;
};



export default App;
