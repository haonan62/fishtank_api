import type {
  AuditEvent,
  Compatibility,
  Conflict,
  Diary,
  DiaryInput,
  Fish,
  FishInput,
  Fishtank,
  ImportResult,
  PictureInput,
  Reminder,
  LoginAnswer,
  OtherSpecies,
  Role,
  SharedFishtank,
  SkippedFish,
  SpeciesWarning,
  Suggestions,
  TankChanges,
  TankSize,
  TemperamentSuggestion,
  User,
} from './types'

const PREFIX = '/fishtank_api'
// The login itself is in a cookie scripts cannot read, the api sets it when logging in.
// This second cookie is readable, its value goes back in CSRF_HEADER with every change, which other sites cannot do
const CSRF_COOKIE = 'fishtank_csrf'
const CSRF_HEADER = 'X-CSRF-Token'
const SAFE_METHODS = ['GET', 'HEAD', 'OPTIONS']

// An error answer of the api, field names the request field that is wrong when the api says so
// retryAfter is the number of seconds to wait when the api answers 429 (too many attempts)
export class ApiError extends Error {
  status: number
  field: string | null
  retryAfter: number | null

  constructor(message: string, status: number, field: string | null = null, retryAfter: number | null = null) {
    super(message)
    this.status = status
    this.field = field
    this.retryAfter = retryAfter
  }
}

// Browser storage can be missing or blocked (private windows), the app then works without remembering
export function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

export function writeStorage(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key)
    else window.localStorage.setItem(key, value)
  } catch {
    // nothing to do, the value is just not remembered
  }
}

let onLoginExpired: (() => void) | null = null

// cookies is document.cookie, "a=1; b=2"
export function cookieValue(cookies: string, name: string): string | null {
  for (const part of cookies.split(';')) {
    const [key, ...value] = part.trim().split('=')
    if (key === name) return decodeURIComponent(value.join('='))
  }
  return null
}

function readCookie(name: string): string | null {
  return typeof document === 'undefined' ? null : cookieValue(document.cookie, name)
}

// true while the browser holds a login, the api removes both cookies when it ends
export function hasSession() {
  return readCookie(CSRF_COOKIE) !== null
}

// called when the api refuses the token, the auth context then asks the user to log in again
export function setLoginExpiredHandler(handler: (() => void) | null) {
  onLoginExpired = handler
}

// a body sent as it is, e.g. a csv file, instead of as json
export class RawBody {
  text: string
  type: string

  constructor(text: string, type: string) {
    this.text = text
    this.type = type
  }
}

async function request<T>(method: string, path: string, body?: unknown, retried = false): Promise<T> {
  const headers: Record<string, string> = {}
  if (body !== undefined) headers['Content-Type'] = body instanceof RawBody ? body.type : 'application/json'
  const csrf = readCookie(CSRF_COOKIE)
  if (csrf && !SAFE_METHODS.includes(method)) headers[CSRF_HEADER] = csrf
  const hadSession = csrf !== null

  let response: Response
  try {
    response = await fetch(PREFIX + path, {
      method,
      headers,
      credentials: 'same-origin',
      body: body === undefined ? undefined : body instanceof RawBody ? body.text : JSON.stringify(body),
    })
  } catch {
    throw new ApiError('Cannot reach the fishtank server, please check your connection', 0)
  }

  const answer = await response.json().catch(() => null)
  if (!response.ok || answer?.status !== 'success') {
    const message = answer?.message ?? `Something went wrong (${response.status})`
    // the api refused the login and removed its cookies
    if (response.status === 401 && hadSession && !hasSession() && path !== '/auth/logout') {
      onLoginExpired?.()
      // reading works as a visitor too, e.g. the catalogue loading at the same time
      if (SAFE_METHODS.includes(method) && !retried && path !== '/auth/me') return request<T>(method, path, body, true)
    }
    const retryAfter = Number(response.headers.get('Retry-After')) || null
    throw new ApiError(message, response.status, answer?.field ?? null, retryAfter)
  }
  return answer as T
}

// Saves a file the api answers with, e.g. the catalogue as csv, through the browser's own download
async function download(path: string, fileName: string) {
  const response = await fetch(PREFIX + path, { credentials: 'same-origin' })
  if (!response.ok) {
    const answer = await response.json().catch(() => null)
    throw new ApiError(answer?.message ?? `Something went wrong (${response.status})`, response.status)
  }
  const url = URL.createObjectURL(await response.blob())
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  URL.revokeObjectURL(url)
}

export const api = {
  register: (username: string, password: string) =>
    request<LoginAnswer>('POST', '/auth/register', { username, password }),
  login: (username: string, password: string) =>
    request<LoginAnswer>('POST', '/auth/login', { username, password }),
  // logout_url is where the browser logs out of the login provider too
  logout: () => request<{ logout_url: string | null }>('POST', '/auth/logout').then((answer) => answer.logout_url),
  // whether people log in at a login provider, e.g. with Google, instead of with a password kept by Fishtank
  usesLoginProvider: () => request<{ provider: boolean }>('GET', '/auth/options').then((answer) => answer.provider),
  me: () => request<{ user: User }>('GET', '/auth/me').then((answer) => answer.user),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ user: User }>('POST', '/auth/password', {
      current_password: currentPassword,
      new_password: newPassword,
    }).then((answer) => answer.user),
  changeUsername: (username: string) =>
    request<{ user: User }>('PATCH', '/auth/me', { username }).then((answer) => answer.user),
  // with a login provider there is no password to confirm with
  deleteAccount: (password?: string) =>
    request<{ logout_url: string | null }>('DELETE', '/auth/me', password === undefined ? {} : { password }).then(
      (answer) => answer.logout_url,
    ),

  listFish: (includeRetired = false) =>
    request<{ fish: Fish[] }>('GET', includeRetired ? '/fish?include_retired=true' : '/fish').then(
      (answer) => answer.fish,
    ),
  getFish: (id: number) => request<{ fish: Fish }>('GET', `/fish/${id}`).then((answer) => answer.fish),
  createFish: (fish: FishInput) => request<{ fish: Fish }>('POST', '/fish', fish).then((answer) => answer.fish),
  updateFish: (id: number, fish: FishInput) =>
    request<{ fish: Fish }>('PATCH', `/fish/${id}`, fish).then((answer) => answer.fish),
  deleteFish: (id: number) => request<unknown>('DELETE', `/fish/${id}`),
  retireFish: (id: number) => request<{ fish: Fish }>('POST', `/fish/${id}/retire`).then((answer) => answer.fish),
  restoreFish: (id: number) => request<{ fish: Fish }>('POST', `/fish/${id}/restore`).then((answer) => answer.fish),

  // the plants, shrimp and snails
  listSpecies: () => request<{ species: OtherSpecies[] }>('GET', '/species').then((answer) => answer.species),
  // what may go wrong for each of them in this tank
  fittingSpecies: (key: string) =>
    request<{ species: { key: string; warnings: SpeciesWarning[] }[] }>('GET', `/fishtanks/${encodeURIComponent(key)}/species`).then(
      (answer) => answer.species,
    ),
  setSpecies: (key: string, speciesKey: string, count: number) =>
    request<{ fishtank: Fishtank }>('PUT', `/fishtanks/${encodeURIComponent(key)}/species/${encodeURIComponent(speciesKey)}`, { count }).then(
      (answer) => answer.fishtank,
    ),

  createTank: (options: { name?: string; size?: TankSize } = {}) =>
    request<{ fishtank: Fishtank }>('POST', '/fishtanks', options).then((answer) => answer.fishtank),
  listTanks: () => request<{ fishtanks: Fishtank[] }>('GET', '/fishtanks').then((answer) => answer.fishtanks),
  getTank: (key: string) =>
    request<{ fishtank: Fishtank }>('GET', `/fishtanks/${encodeURIComponent(key)}`).then((answer) => answer.fishtank),
  updateTank: (key: string, changes: TankChanges) =>
    request<{ fishtank: Fishtank }>('PATCH', `/fishtanks/${encodeURIComponent(key)}`, changes).then(
      (answer) => answer.fishtank,
    ),
  deleteTank: (key: string) => request<unknown>('DELETE', `/fishtanks/${encodeURIComponent(key)}`),
  saveTank: (key: string) =>
    request<{ fishtank: Fishtank }>('POST', `/fishtanks/${encodeURIComponent(key)}/save`).then(
      (answer) => answer.fishtank,
    ),
  addFish: (key: string, fish: number[]) =>
    request<{ fishtank: Fishtank }>('POST', `/fishtanks/${encodeURIComponent(key)}/add`, { fish }).then(
      (answer) => answer.fishtank,
    ),
  removeFish: (key: string, fish: number[]) =>
    request<{ fishtank: Fishtank }>('POST', `/fishtanks/${encodeURIComponent(key)}/remove`, { fish }).then(
      (answer) => answer.fishtank,
    ),
  compatible: (key: string) =>
    request<Compatibility>('GET', `/fishtanks/${encodeURIComponent(key)}/compatible`),
  conflicts: (key: string, fishId: number) =>
    request<{ conflicts: Conflict[] }>('GET', `/fishtanks/${encodeURIComponent(key)}/conflicts/${fishId}`).then((answer) => answer.conflicts),
  suggestions: (key: string, limit: number) =>
    request<Suggestions>('GET', `/fishtanks/${encodeURIComponent(key)}/suggestions?limit=${limit}`),

  // every change answers with the whole diary
  getDiary: (key: string) => request<Diary>('GET', `/fishtanks/${encodeURIComponent(key)}/diary`),
  addDiaryEntry: (key: string, entry: DiaryInput) =>
    request<Diary>('POST', `/fishtanks/${encodeURIComponent(key)}/diary`, entry),
  updateDiaryEntry: (key: string, id: number, entry: DiaryInput) =>
    request<Diary>('PATCH', `/fishtanks/${encodeURIComponent(key)}/diary/${id}`, entry),
  removeDiaryEntry: (key: string, id: number) =>
    request<Diary>('DELETE', `/fishtanks/${encodeURIComponent(key)}/diary/${id}`),

  // since is when the tank was set up, now when it is left out
  startGuide: (key: string, since?: string) =>
    request<Diary>('POST', `/fishtanks/${encodeURIComponent(key)}/diary/guide`, since === undefined ? {} : { since }),
  setSchedule: (key: string, days: number) => request<Diary>('PUT', `/fishtanks/${encodeURIComponent(key)}/diary/schedule`, { days }),
  removeSchedule: (key: string) => request<Diary>('DELETE', `/fishtanks/${encodeURIComponent(key)}/diary/schedule`),
  listReminders: () => request<{ reminders: Reminder[] }>('GET', '/reminders').then((answer) => answer.reminders),
  stopGuide: (key: string) => request<Diary>('DELETE', `/fishtanks/${encodeURIComponent(key)}/diary/guide`),

  listUsers: () => request<{ users: User[] }>('GET', '/users').then((answer) => answer.users),
  setRole: (id: number, role: Role) =>
    request<{ user: User }>('PATCH', `/users/${id}`, { role }).then((answer) => answer.user),

  shareTank: (key: string) =>
    request<{ fishtank: Fishtank }>('POST', `/fishtanks/${encodeURIComponent(key)}/share`).then((answer) => answer.fishtank),
  stopSharingTank: (key: string) =>
    request<{ fishtank: Fishtank }>('DELETE', `/fishtanks/${encodeURIComponent(key)}/share`).then((answer) => answer.fishtank),
  getSharedTank: (token: string) =>
    request<{ fishtank: SharedFishtank }>('GET', `/shared/${encodeURIComponent(token)}`).then((answer) => answer.fishtank),
  copyTank: (key: string) =>
    request<{ fishtank: Fishtank; skipped: SkippedFish[] }>('POST', `/fishtanks/${encodeURIComponent(key)}/copy`),
  copySharedTank: (token: string) =>
    request<{ fishtank: Fishtank; skipped: SkippedFish[] }>('POST', `/shared/${encodeURIComponent(token)}/copy`),

  suggestTemperament: (fishId: number, suggestion: Partial<TemperamentSuggestion>) =>
    request<{ suggestion: TemperamentSuggestion }>('POST', `/fish/${fishId}/suggestions`, suggestion).then(
      (answer) => answer.suggestion,
    ),
  listSuggestions: (status: 'pending' | 'approved' | 'rejected' | 'all' = 'pending') =>
    request<{ suggestions: TemperamentSuggestion[]; pending: number }>('GET', `/suggestions?status=${status}`),
  approveSuggestion: (id: number) =>
    request<{ suggestion: TemperamentSuggestion; fish: Fish }>('POST', `/suggestions/${id}/approve`),
  rejectSuggestion: (id: number) =>
    request<{ suggestion: TemperamentSuggestion }>('POST', `/suggestions/${id}/reject`).then((answer) => answer.suggestion),

  addPicture: (fishId: number, picture: PictureInput) =>
    request<{ fish: Fish }>('POST', `/fish/${fishId}/pictures`, picture).then((answer) => answer.fish),
  removePicture: (fishId: number, pictureId: number) =>
    request<{ fish: Fish }>('DELETE', `/fish/${fishId}/pictures/${pictureId}`).then((answer) => answer.fish),

  exportFish: (reviewOnly: boolean) =>
    download(reviewOnly ? '/fish/export.csv?review=true' : '/fish/export.csv', reviewOnly ? 'fish-to-review.csv' : 'fish.csv'),
  importFish: (csv: string, dryRun: boolean) =>
    request<ImportResult>('POST', dryRun ? '/fish/import?dry_run=true' : '/fish/import', new RawBody(csv, 'text/csv')),

  listAudit: (options: { fishId?: number; before?: number } = {}) => {
    const params = new URLSearchParams()
    if (options.fishId !== undefined) params.set('fish_id', String(options.fishId))
    if (options.before !== undefined) params.set('before', String(options.before))
    return request<{ events: AuditEvent[]; more: boolean }>('GET', `/audit?${params}`)
  },
}
