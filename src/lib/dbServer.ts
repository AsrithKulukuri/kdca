import fs from 'fs'
import os from 'os'
import path from 'path'

const REPO_MOCK_DB_PATH = path.join(process.cwd(), 'src/lib/mock_db.json')
const TMP_MOCK_DB_PATH = path.join(os.tmpdir(), 'kdca_mock_db.json')

declare global {
  var __kdcaMockPlayersCache: any[] | undefined
}

function isReadOnlyFsError(err: unknown): boolean {
  const code = (err as { code?: string })?.code
  return code === 'EROFS' || code === 'EACCES' || code === 'EPERM'
}

// Initial seed data if file doesn't exist
const DEFAULT_SEED_PLAYERS = [
  {
    id: "mock-player-1",
    reg_number: "KDCA-2026-88741",
    password: "password123",
    full_name: "Aditya Vardhan",
    phone: "+919988776655",
    email: "aditya.v@example.com",
    dob: "2008-05-14",
    age_group: "U18",
    role: "batsman",
    experience: "district",
    cricheros_link: "https://cricheroes.in/player-profile/1",
    aadhaar_last4: "5678",
    aadhaar_encrypted: "YWVzLTI1Ni1rZXktS0RDQTo6MTIzNDU2Nzg1Njc4OjpTRUNVUkU=",
    status: "approved",
    payment_status: "paid",
    payment_ref: "pay_mock_111",
    rejection_reason: null,
    qr_code_url: "https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=KDCA%7Cplayer%7Cmock-player-1",
    notification_sent: true,
    created_at: "2026-06-01T12:00:00.000Z"
  },
  {
    id: "mock-player-2",
    reg_number: "KDCA-2026-44215",
    password: "password123",
    full_name: "Rohan Sharma",
    phone: "+918877665544",
    email: "rohan.s@example.com",
    dob: "2010-09-20",
    age_group: "U16",
    role: "bowler",
    experience: "none",
    cricheros_link: "",
    aadhaar_last4: "4321",
    aadhaar_encrypted: "YWVzLTI1Ni1rZXktS0RDQTo6ODc2NTQzMjE0MzIxOjpTRUNVUkU=",
    status: "pending",
    payment_status: "pending",
    payment_ref: "",
    rejection_reason: null,
    qr_code_url: "",
    notification_sent: false,
    created_at: "2026-07-01T08:30:00.000Z"
  }
]

export function loadMockPlayers(): any[] {
  if (globalThis.__kdcaMockPlayersCache) {
    return globalThis.__kdcaMockPlayersCache
  }

  for (const candidate of [TMP_MOCK_DB_PATH, REPO_MOCK_DB_PATH]) {
    try {
      if (fs.existsSync(candidate)) {
        const parsed = JSON.parse(fs.readFileSync(candidate, 'utf-8'))
        if (Array.isArray(parsed)) {
          globalThis.__kdcaMockPlayersCache = parsed
          return parsed
        }
      }
    } catch (e) {
      console.error("Error reading mock database:", e)
    }
  }

  const seeded = [...DEFAULT_SEED_PLAYERS]
  globalThis.__kdcaMockPlayersCache = seeded
  return seeded
}

export function saveMockPlayers(players: any[]) {
  globalThis.__kdcaMockPlayersCache = players
  const preferredPath = process.env.VERCEL ? TMP_MOCK_DB_PATH : REPO_MOCK_DB_PATH

  for (const targetPath of [preferredPath, TMP_MOCK_DB_PATH]) {
    try {
      const dir = path.dirname(targetPath)
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true })
      }
      fs.writeFileSync(targetPath, JSON.stringify(players, null, 2), 'utf-8')
      return
    } catch (e) {
      if (!isReadOnlyFsError(e) || targetPath === TMP_MOCK_DB_PATH) {
        console.error("Error writing mock database:", e)
        return
      }
    }
  }
}
