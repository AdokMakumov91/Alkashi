import { supabase } from './supabase';

export type RoomStatus = 'lobby' | 'playing' | 'finished' | 'closed';

export interface RoomState {
  id: string;
  code: string;
  status: RoomStatus;
  target_taps: number;
  go_at: string | null;
  winner_id: string | null;
  winner_name: string | null;
  finished_at: string | null;
  server_now: string;
  players_count: number;
  is_host: boolean;
  me: { name: string; late: boolean; taps: number; rank: number | null } | null;
}

export interface LeaderRow {
  user_id: string;
  name: string;
  taps: number;
  rank: number;
}

export interface Leaderboard {
  players_count: number;
  active_count: number;
  server_now: string;
  top: LeaderRow[];
}

export interface PeekResult {
  exists: boolean;
  status?: RoomStatus;
  joined: boolean;
  name?: string | null;
  is_host?: boolean;
}

export interface TapResult {
  accepted: boolean;
  taps: number;
  status: RoomStatus;
  winner_id: string | null;
  server_now: string;
}

export type ErrorCode =
  | 'network'
  | 'room_not_found'
  | 'room_closed'
  | 'room_full'
  | 'not_host'
  | 'not_member'
  | 'not_player'
  | 'host_only'
  | 'too_many_rooms'
  | 'bad_status'
  | 'no_players'
  | 'not_authenticated'
  | 'unknown';

const KNOWN: ErrorCode[] = [
  'room_not_found',
  'room_closed',
  'room_full',
  'not_host',
  'not_member',
  'not_player',
  'host_only',
  'too_many_rooms',
  'bad_status',
  'no_players',
  'not_authenticated',
];

export class ApiError extends Error {
  code: ErrorCode;
  constructor(code: ErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export function toApiError(e: unknown): ApiError {
  if (e instanceof ApiError) return e;
  const message =
    e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : String(e);
  const known = KNOWN.find((c) => message.includes(c));
  if (known) return new ApiError(known, message);
  if (/fetch|network|load failed|timeout|abort/i.test(message)) return new ApiError('network', message);
  return new ApiError('unknown', message);
}

export function errorText(code: ErrorCode): string {
  switch (code) {
    case 'network':
      return 'Нет соединения с сервером. Пробуем переподключиться…';
    case 'room_not_found':
      return 'Комната не найдена. Проверьте ссылку или код.';
    case 'room_closed':
      return 'Эта комната закрыта ведущим.';
    case 'room_full':
      return 'В комнате нет свободных мест.';
    case 'not_host':
      return 'Это действие доступно только ведущему комнаты.';
    case 'not_member':
      return 'Вы не участник этой комнаты.';
    case 'not_player':
      return 'Вы ещё не вступили в эту комнату.';
    case 'host_only':
      return 'База ещё не обновлена: выполните в Supabase миграцию 4 (файл supabase/migrations/20261220000004_anonymous_hosts.sql).';
    case 'too_many_rooms':
      return 'У вас слишком много открытых комнат (максимум 30). Закройте ненужные.';
    case 'bad_status':
      return 'Сейчас это действие недоступно.';
    case 'no_players':
      return 'Нельзя начать игру: в комнате нет игроков.';
    case 'not_authenticated':
      return 'Сессия не найдена. Обновите страницу.';
    default:
      return 'Что-то пошло не так. Попробуйте ещё раз.';
  }
}

async function call<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  try {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) throw error;
    return data as T;
  } catch (e) {
    throw toApiError(e);
  }
}

export const api = {
  createRoom: (target = 150) => call<RoomState>('create_room', { p_target: target }),
  startGame: (code: string) => call<RoomState>('start_game', { p_code: code }),
  stopGame: (code: string) => call<RoomState>('stop_game', { p_code: code }),
  resetGame: (code: string) => call<RoomState>('reset_game', { p_code: code }),
  closeRoom: (code: string) => call<RoomState>('close_room', { p_code: code }),
  peekRoom: (code: string) => call<PeekResult>('peek_room', { p_code: code }),
  joinRoom: (code: string, name: string) => call<RoomState>('join_room', { p_code: code, p_name: name }),
  getRoomState: (code: string) => call<RoomState>('get_room_state', { p_code: code }),
  getLeaderboard: (code: string, limit = 10) =>
    call<Leaderboard>('get_leaderboard', { p_code: code, p_limit: limit }),
  submitTaps: (code: string, total: number) => call<TapResult>('submit_taps', { p_code: code, p_total: total }),
};

export async function fetchPlayers(roomId: string): Promise<{ name: string; late: boolean }[]> {
  try {
    const { data, error } = await supabase
      .from('players')
      .select('name, late')
      .eq('room_id', roomId)
      .order('joined_at', { ascending: true })
      .limit(500);
    if (error) throw error;
    return (data ?? []) as { name: string; late: boolean }[];
  } catch (e) {
    throw toApiError(e);
  }
}
