import fs from 'fs'
import path from 'path'

const MOCK_DB_PATH = path.join(process.cwd(), 'src/lib/mock_db.json')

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
  try {
    if (fs.existsSync(MOCK_DB_PATH)) {
      const fileData = fs.readFileSync(MOCK_DB_PATH, 'utf-8')
      return JSON.parse(fileData)
    }
  } catch (e) {
    console.error("Error reading mock database:", e)
  }

  // Seed file with defaults if not exists
  saveMockPlayers(DEFAULT_SEED_PLAYERS)
  return DEFAULT_SEED_PLAYERS
}

export function saveMockPlayers(players: any[]) {
  try {
    const dir = path.dirname(MOCK_DB_PATH)
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true })
    }
    fs.writeFileSync(MOCK_DB_PATH, JSON.stringify(players, null, 2), 'utf-8')
  } catch (e) {
    console.error("Error writing mock database:", e)
  }
}
