// Типы ответов API «Попутно». Поля — как в api/src (snake_case).

export type Point = { lat: number; lon: number };

export type Place = {
    id: string;
    source: "place" | "address" | "map" | "geo";
    name?: string;
    kind?: string;
    kind_label?: string;
    label: string;
    sublabel: string;
    point: Point;
    /** Радиус «гибкого» поиска: для города — весь город, иначе пешком. */
    radius_m?: number;
    region?: string | null;
    population?: number | null;
};

export type Prefs = {
    chat?: "quiet" | "normal" | "talkative";
    music?: "no" | "quiet" | "yes";
    smoking?: "no" | "yes";
    pets?: "no" | "yes";
};

export type UserStats = {
    rating: number | null;
    reviews_count: number;
    trips_as_driver: number;
    trips_as_passenger: number;
};

export type Role = "user" | "support" | "admin";

export type Me = UserStats & {
    id: string;
    email: string;
    name: string;
    phone: string | null;
    bio: string | null;
    birth_year: number | null;
    avatar_seed: string;
    avatar_url?: string | null;
    prefs: Prefs;
    trusted_contacts: { name: string; email: string }[];
    created_at: string;
    /** Роль нужна только для ссылки в админку: доступ проверяет API. */
    role: Role;
};

export type PublicUser = UserStats & {
    id: string;
    name: string;
    bio: string | null;
    age: number | null;
    avatar_seed: string;
    avatar_url?: string | null;
    prefs: Prefs;
    created_at: string;
};

export type Fuel = "ai92" | "ai95" | "diesel" | "lpg" | "electric";

export type Car = {
    id: string;
    user_id: string;
    brand: string;
    model: string;
    color: string;
    plate: string | null;
    fuel: Fuel;
    consumption: number;
    seats: number;
};

export type Cost = {
    fuel: Fuel;
    consumption: number;
    fuel_used: number;
    fuel_price: number;
    fuel_rub: number;
    toll_km: number;
    toll_rub: number;
    total_rub: number;
    seats: number;
    seat_cap: number;
    rub_per_km: number;
};

export type TripStatus =
    "published" | "in_progress" | "completed" | "cancelled";

export type Trip = {
    id: string;
    status: TripStatus;
    origin: { label: string; point: Point };
    dest: { label: string; point: Point };
    departure_at: string;
    arrival_at: string;
    distance_m: number;
    duration_s: number;
    toll_m: number;
    seats_total: number;
    seats_free: number;
    max_detour_s: number;
    price: number;
    price_cap: number;
    cost: Cost;
    instant_booking: boolean;
    comment: string | null;
    polyline: string;
    driver: {
        id: string;
        name: string;
        avatar_seed: string;
        avatar_url?: string | null;
        rating: number | null;
        reviews_count: number;
        prefs: Prefs;
    };
    car: {
        id: string;
        brand: string;
        model: string;
        color: string;
        fuel: Fuel;
        consumption: number;
    };
    pending_count: number | null;
};

export type StopKind = "door" | "fuel" | "bus_stop" | "parking" | "rest_area";

export type StopOption = {
    key: string;
    kind: StopKind;
    label: string;
    near: string | null;
    point: Point;
    walk_s: number;
    walk_m: number;
    access: "walk" | "transit";
    at: string;
    offset_s: number;
};

export type PassengerPrice = {
    price: number;
    share: number;
    base: number;
    detour: number;
    seats: number;
};

export type Match = {
    trip_id: string;
    pickup: StopOption;
    dropoff: StopOption;
    arrive_at: string;
    detour_s: number;
    detour_m: number;
    segment_m: number;
    price: PassengerPrice;
    wait_s?: number;
    trip: Trip;
};

export type Journey = {
    legs: Match[];
    transfers: number;
    depart_at: string;
    arrive_at: string;
    price: number;
    hubs: string[];
};

export type Hub = {
    place_id: number;
    name: string;
    region: string | null;
    offset_s: number;
    distance_m: number;
};

export type TripStop = {
    type: "pickup" | "dropoff";
    booking_id: string;
    passenger: {
        id: string;
        name: string;
        avatar_seed: string;
        avatar_url?: string | null;
    };
    seats: number;
    label: string;
    kind: StopKind | null;
    offset_s: number;
    point: Point;
};

export type BookingStatus =
    "pending" | "confirmed" | "rejected" | "cancelled" | "completed";

export type Booking = {
    id: string;
    trip_id: string;
    status: BookingStatus;
    trip_status: TripStatus;
    seats: number;
    price: number;
    price_parts: PassengerPrice | null;
    detour_s: number;
    distance_m: number;
    message: string | null;
    journey_id: string | null;
    leg: number | null;
    route: string;
    pickup: {
        label: string;
        kind: StopKind | null;
        walk_s: number;
        access: "walk" | "transit";
        point: Point;
        at: string;
    };
    dropoff: {
        label: string;
        kind: StopKind | null;
        walk_s: number;
        access: "walk" | "transit";
        point: Point;
        at: string;
    };
    passenger: {
        id: string;
        name: string;
        avatar_seed: string;
        avatar_url?: string | null;
        rating: number | null;
        phone: string | null;
    };
    driver: {
        id: string;
        name: string;
        avatar_seed: string;
        avatar_url?: string | null;
        phone: string | null;
    };
    created_at: string;
    polyline?: string;
};

export type TripDetails = {
    trip: Trip;
    hubs: Hub[];
    stops: TripStop[];
    is_driver: boolean;
    my_booking: Booking | null;
    bookings: Booking[] | null;
    match?: Omit<Match, "trip"> | null;
};

export type RoutePreview = {
    preview_id: string;
    distance_m: number;
    duration_s: number;
    toll_m: number;
    polyline: string;
    cost: Cost;
    demand: number;
};

export type WeatherRisk = {
    type: "ice" | "snow" | "rain" | "wind" | "fog" | "storm";
    level: 1 | 2;
    text: string;
};

export type WeatherPoint = {
    point: Point;
    offset_s: number;
    at: string;
    temperature: number;
    precipitation: number | null;
    snowfall: number | null;
    gusts: number | null;
    visibility: number | null;
    code: number | null;
    risks: WeatherRisk[];
};

export type Weather =
    | { available: false; reason: string }
    | {
          available: true;
          points: WeatherPoint[];
          score: number;
          level: 0 | 1 | 2;
          summary: string[];
          departures?: {
              best: DepartureOption | null;
              options: DepartureOption[];
          };
      };

export type DepartureOption = {
    departure_at: string;
    shift_s: number;
    score: number;
    level: number;
};

export type Notification = {
    id: number;
    type: string;
    title: string;
    body: string;
    link: string | null;
    read_at: string | null;
    created_at: string;
};

export type ChatThread = {
    trip_id: string;
    passenger_id: string;
    route: string;
    departure_at: string;
    status: TripStatus;
    peer: {
        id: string;
        name: string;
        avatar_seed: string;
        avatar_url?: string | null;
    };
    role: "driver" | "passenger";
    last: {
        body: string | null;
        kind: AttachmentKind | "text";
        name: string | null;
        at: string;
        mine: boolean;
    };
    unread: number;
};

export type AttachmentKind = "image" | "file";

/** Вложение отдаётся через API (`url`), а не прямой ссылкой: переписка личная. */
export type ChatAttachment = {
    kind: AttachmentKind;
    name: string;
    mime: string;
    size: number;
    url: string;
    thumb_url: string | null;
    width: number | null;
    height: number | null;
};

export type ChatMessage = {
    id: number;
    sender_id: string;
    body: string | null;
    attachment: ChatAttachment | null;
    created_at: string;
    read: boolean;
    /** Только в браузере: сообщение ещё не подтверждено сервером. */
    pending?: boolean;
};

/** Открытый диалог: сообщения и контекст поездки, о которой он идёт. */
export type Chat = {
    messages: ChatMessage[];
    peer: {
        id: string;
        name: string;
        avatar_seed: string;
        avatar_url?: string | null;
    };
    route: string;
    trip: {
        id: string;
        origin: string;
        dest: string;
        departure_at: string;
        status: TripStatus;
        role: "driver" | "passenger";
        booking: {
            /** Отменённую бронь в диалоге не показываем — её не отдаёт API. */
            status: Exclude<BookingStatus, "cancelled">;
            seats: number;
            pickup: string;
            price: number;
        } | null;
    };
};

export type Review = {
    id: string;
    rating: number;
    text: string | null;
    role: "driver" | "passenger";
    created_at: string;
    author: {
        id: string;
        name: string;
        avatar_seed: string;
        avatar_url?: string | null;
    };
    route: string;
};

/** Ориентир цены, пока водителя ещё нет: расчёт по типовой машине. */
export type RideEstimate = {
    distance_m: number;
    duration_s: number;
    price: number;
    price_min: number;
    price_max: number;
    polyline: string;
};

export type RideRequest = {
    id: string;
    status: "open" | "closed" | "expired";
    origin: { label: string; point: Point; radius_m: number };
    dest: { label: string; point: Point; radius_m: number };
    window_start: string;
    window_end: string;
    seats: number;
    comment: string | null;
    estimate: Pick<RideEstimate, "price" | "distance_m" | "duration_s"> | null;
    matches: {
        trip_id: string;
        detour_s: number;
        source: "auto" | "invite";
        departure_at: string;
        driver: string;
    }[];
    created_at: string;
};

/** Запрос попутчика глазами водителя: кого он подобрал бы по дороге. */
export type RequestOffer = {
    id: string;
    passenger: {
        id: string;
        name: string;
        avatar_seed: string;
        avatar_url?: string | null;
        rating: number | null;
        reviews_count: number;
        rides: number;
    };
    origin: { label: string; point: Point; radius_m: number };
    dest: { label: string; point: Point; radius_m: number };
    window_start: string;
    window_end: string;
    /** Ширина окна отправления, ч. */
    window_h: number;
    seats: number;
    comment: string | null;
    /** Секунды от старта водителя до посадки и высадки. */
    pickup_s: number;
    dropoff_s: number;
    /** Отклонение точек от маршрута и оценка лишних километров. */
    off_route_m: number;
    detour_m: number;
    share: number;
    price: number;
    /** Насколько подходит, 0..1: крюк, общий путь, гибкость, репутация. */
    fit: number;
};

export type RequestSearchResult = {
    route: {
        distance_m: number;
        duration_s: number;
        toll_m: number;
        polyline: string;
    };
    cost: Cost;
    items: RequestOffer[];
};

export type Overview = {
    stats: {
        trips: number;
        seats: number;
        requests: number;
        cities: number;
        users: number;
    };
    trips: {
        id: string;
        from: string;
        to: string;
        departure_at: string;
        price: number;
        seats_free: number;
        polyline: string;
    }[];
};

/** Контур рабочего региона: границы для карт и рамка обитаемой части. */
export type ServiceArea = {
    regions: number;
    geometry: GeoJSON.MultiPolygon | null;
    bbox: [number, number, number, number] | null;
    core: [number, number, number, number] | null;
};

/** Направление на карте спроса: сколько мест ищут и сколько свободно в поездках. */
export type DemandFlow = {
    from: { name: string; slug: string; point: Point };
    to: { name: string; slug: string; point: Point };
    demand: number;
    supply: number;
};

export type Demand = {
    hexagons: { geometry: GeoJSON.Polygon; count: number }[];
    flows: DemandFlow[];
    /** Спрос по дням на две недели вперёд: когда ехать. */
    days: { date: string; seats: number }[];
};

/** Поездка водителя и сколько попутчиков ждёт вдоль неё. */
export type MyDemand = {
    trip_id: string;
    origin_label: string;
    dest_label: string;
    departure_at: string;
    seats_free: number;
    waiting: number;
};

export type LivePosition = {
    tripId: string;
    lat: number;
    lon: number;
    speed: number | null;
    heading: number | null;
    accuracy: number | null;
    ts: number;
    simulated: boolean;
};

export type LiveEta = {
    tripId: string;
    m: number;
    delayS: number;
    offRouteM: number;
    arrivalS: number;
    stops: {
        bookingId: string;
        passengerId: string;
        type: "pickup" | "dropoff";
        offsetS: number;
        label: string;
        etaS: number;
    }[];
};

export type DirectionPlace = {
    slug: string;
    name: string;
    region: string | null;
    population: number;
    point: Point;
    radius_m: number;
};

export type DirectionTrip = {
    trip_id: string;
    departure_at: string;
    arrival_at: string;
    duration_s: number;
    distance_m: number;
    price: number;
    seats_free: number;
    instant_booking: boolean;
    driver: {
        name: string;
        avatar_seed: string;
        avatar_url?: string | null;
        rating: number | null;
    };
    car: { brand: string; model: string };
};

/** Посадочная страница направления «город → город». */
export type Direction = {
    from: DirectionPlace;
    to: DirectionPlace;
    trips: DirectionTrip[];
    stats: {
        trips: number;
        price: number | null;
        duration_s: number | null;
        distance_m: number | null;
    };
    related: { slug: string; name: string; trips: number }[];
};

export type PopularDirection = {
    from: { slug: string; name: string };
    to: { slug: string; name: string };
    trips: number;
    price: number;
};

// --- Админка ---------------------------------------------------------------

export type AdminSession =
    | { staff: false }
    | {
          staff: true;
          role: Role;
          name: string;
          /** Подключён ли аутентификатор; без него в админку не пускают. */
          totp: boolean;
          unlocked: boolean;
          /** Стенд разрешает войти без второго фактора (флаг окружения). */
          can_skip: boolean;
      };

export type Delta = { value: number; prev: number; total: number };

export type OverviewSeries = {
    date: string;
    users: number;
    trips: number;
    bookings: number;
    messages: number;
};

export type AdminOverview = {
    cards: Record<
        "users" | "trips" | "bookings" | "requests" | "messages" | "reviews",
        Delta
    >;
    series: OverviewSeries[];
    funnel: { since: string; steps: { step: string; count: number }[] };
    live: Record<string, number>;
    directions: { from: string; to: string; count: number }[];
    statuses: {
        trips: Record<string, number>;
        bookings: Record<string, number>;
    };
    traffic: {
        hours: { at: string; count: number; errors: number; p95: number }[];
        slow: { path: string; count: number; p95: number }[];
        errors: { message: string; count: number; last: string }[];
    };
    days: number;
    logs: LogVolume;
    audit: { action: string; count: number }[];
};

export type LogVolume = {
    rows: number;
    oldest: string | null;
    size: string;
    day: number;
    errors_day: number;
};

export type LogEntry = {
    id: number;
    at: string;
    level: number;
    level_name: string;
    channel: string;
    message: string;
    request_id: string | null;
    user: { id: string; name: string } | null;
    ip: string | null;
    method: string | null;
    path: string | null;
    status: number | null;
    duration_ms: number | null;
    context: Record<string, unknown>;
};

export type LogFacets = {
    levels: Record<string, number>;
    channels: Record<string, number>;
    series: { at: string; count: number; errors: number }[];
};

export type LogPage = {
    items: LogEntry[];
    next: number | null;
    total: number;
    facets?: LogFacets;
};

export type AuditEntry = {
    id: number;
    at: string;
    action: string;
    subject_type: string | null;
    subject_id: string | null;
    reason: string | null;
    details: Record<string, unknown>;
    ip: string | null;
    request_id: string | null;
    actor: { id: string; name: string; email: string } | null;
};

export type AdminUserRow = {
    id: string;
    name: string;
    email: string;
    role: Role;
    avatar_seed: string;
    avatar_url?: string | null;
    created_at: string;
    blocked_at: string | null;
    blocked_reason: string | null;
    last_seen_at: string | null;
    trips: number;
    bookings: number;
    rating: number | null;
};

export type AdminUser = AdminUserRow & {
    phone: string | null;
    bio: string | null;
    birth_year: number | null;
    locale: string;
    totp: boolean;
    requests: number;
    messages: number;
    reviews: number;
    cars: number;
    sessions: number;
    recent_trips: {
        id: string;
        origin_label: string;
        dest_label: string;
        departure_at: string;
        status: TripStatus;
        price: number;
    }[];
    recent_bookings: {
        id: string;
        trip_id: string;
        status: BookingStatus;
        seats: number;
        price: number;
        origin_label: string;
        dest_label: string;
        departure_at: string;
    }[];
};

/** Справка по человеку: всё, что сервис о нём хранит. */
export type Dossier = {
    user: AdminUser;
    trips: Record<string, unknown>[];
    bookings: Record<string, unknown>[];
    requests: Record<string, unknown>[];
    cars: Record<string, unknown>[];
    reviews: Record<string, unknown>[];
    chats: Record<string, unknown>[];
    logins: {
        at: string;
        message: string;
        ip: string | null;
        context: Record<string, unknown>;
    }[];
    addresses: {
        ip: string;
        count: number;
        first_at: string;
        last_at: string;
    }[];
    safety: Record<string, unknown>[];
    generated_at: string;
    issued_to: { id: string; name: string; email: string };
    reason: string;
};

export type AdminTrip = {
    id: string;
    origin_label: string;
    dest_label: string;
    departure_at: string;
    status: TripStatus;
    price: number;
    seats_total: number;
    seats_free: number;
    created_at: string;
    driver_id: string;
    driver_name: string;
    bookings: number;
};

export type AdminReview = {
    id: string;
    rating: number;
    text: string | null;
    role: "driver" | "passenger";
    created_at: string;
    trip_id: string;
    author_id: string;
    author_name: string;
    target_id: string;
    target_name: string;
};

export type SosEvent = {
    id: number;
    created_at: string;
    trip_id: string;
    user_id: string;
    user_name: string;
    phone: string | null;
    origin_label: string;
    dest_label: string;
    status: TripStatus;
    lat: number;
    lon: number;
};

export type SystemState = {
    services: { name: string; ok: boolean; detail: string }[];
    tables: { name: string; rows: number; size: string }[];
    logs: LogVolume;
    settings: Record<string, string | number | boolean>;
    schema: Record<string, { type: string; default: unknown }>;
    fuel: { fuel: Fuel; price: number; updated_at: string }[];
};
