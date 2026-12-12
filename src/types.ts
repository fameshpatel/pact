export type HabitColor =
  | 'emerald'
  | 'cyan'
  | 'amber'
  | 'violet'
  | 'rose'
  | 'orange'
  | 'sky'
  | 'pink';

export interface MetricField {
  key: string;
  label: string;
  unit: string;
}

export interface GeofenceConfig {
  name: string;
  lat: number;
  lng: number;
  radiusMeters: number;
  required: boolean;
}

export interface UserProfile {
  id: string;
  name: string;
  avatarEmoji: string;
  createdAt: number;
  demoModeEnabled: boolean;
}

export interface Habit {
  id: string;
  name: string;
  icon: string;
  color: HabitColor;
  weeklyGoal: number;
  activeDays?: number[]; // 0 (Sun) - 6 (Sat); omitted/empty means all days
  geofence: GeofenceConfig | null;
  requirePhoto?: boolean;
  isPrivate?: boolean;
  unit?: string;
  metricFields?: MetricField[];
  presets?: string[];
  createdAt: number;
  archived?: boolean;
}

export interface PartnerReaction {
  id: string;
  fromPeerId: string;
  fromName: string;
  emoji: string;
  createdAt: number;
}

export interface PartnerApproval {
  byId: string;
  byName: string;
  at: number;
}

export interface GeoProof {
  lat: number;
  lng: number;
  distanceMeters: number;
  zoneName: string;
  verified: boolean;
}

export interface ExerciseEntry {
  name: string;
  weight?: number;
  reps?: number;
}

export interface CheckIn {
  id: string;
  habitId: string;
  habitName: string;
  ownerId: string;
  dateKey: string; // YYYY-MM-DD
  timestamp: number;
  durationMinutes?: number;
  intensity?: 1 | 2 | 3;
  value?: number;
  metrics?: Record<string, number>;
  exercises?: ExerciseEntry[];
  subTag?: string;
  isPrivate?: boolean;
  includeInWagers?: boolean;
  excludeFromWagers?: boolean;
  targetWagerIds?: string[];
  note?: string;
  photoDataUrl?: string;
  geo: GeoProof | null;
  signature: string;
  reactions?: PartnerReaction[];
  approvals?: PartnerApproval[];
}

export interface PartnerHabitSummary {
  id: string;
  name: string;
  icon: string;
  color: HabitColor;
}

export interface Partner {
  id: string;
  name: string;
  avatarEmoji: string;
  linkedAt: number;
  lastSyncedAt: number | null;
  currentStreak: number;
  habitsSummary: PartnerHabitSummary[];
  recentCheckIns: CheckIn[];
}

export type SettlementInterval = 'end' | 'daily' | 'weekly' | 'monthly';

export interface Wager {
  id: string;
  title: string;
  habitName: string;
  icon?: string;
  metricFields?: MetricField[];
  presets?: string[];
  targetPerWeek: number;
  durationDays: number;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  stakes: string;
  challengerId: string;
  challengerName: string;
  opponentId: string;
  opponentName: string;
  extraParticipants?: Array<{ id: string; name: string }>;
  status: 'active' | 'completed';
  settlementInterval?: SettlementInterval;
  optedInPrivateUserIds?: string[];
  participantCounts?: Record<string, number>;
  winnerId?: string | 'tie' | null;
  settledAt?: number | null;
  createdAt: number;
}

export type NavTab = 'today' | 'heatmaps' | 'wagers' | 'squad';

export interface SyncPayload {
  version: 1;
  sender: {
    id: string;
    name: string;
    avatarEmoji: string;
    currentStreak: number;
    habitsSummary: PartnerHabitSummary[];
  };
  checkIns: CheckIn[];
  wagers: Wager[];
  reactions: Array<{
    checkInId: string;
    reaction: PartnerReaction;
  }>;
  generatedAt: number;
}

export interface BackupData {
  version: 1;
  exportedAt: number;
  profile: UserProfile | null;
  habits: Habit[];
  checkIns: CheckIn[];
  partners: Partner[];
  wagers: Wager[];
}
