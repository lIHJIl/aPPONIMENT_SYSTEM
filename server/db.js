const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const crypto = require('crypto');

const dbPath = process.env.DB_PATH
    ? path.resolve(__dirname, process.env.DB_PATH)
    : path.resolve(__dirname, 'clinic.db');

const db = new sqlite3.Database(dbPath, (err) => {
    if (err) {
        console.error('Error opening database:', err.message);
    } else {
        console.log('Connected to the SQLite database.');
    }
});

const hashPasswordSync = (password) => {
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(password, salt, 64).toString('hex');
    return `${salt}:${derived}`;
};

const initDb = () => {
    db.serialize(() => {
        db.run('PRAGMA foreign_keys = ON');
        db.run('PRAGMA journal_mode = WAL');

        // Doctors Table
        db.run(`CREATE TABLE IF NOT EXISTS doctors (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            specialty TEXT,
            experience INTEGER,
            image TEXT,
            consultation_fee REAL NOT NULL DEFAULT 50.0
        )`);

        // Patients Table
        db.run(`CREATE TABLE IF NOT EXISTS patients (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            age INTEGER,
            phone TEXT,
            history TEXT,
            email TEXT,
            password TEXT
        )`);

        // Appointments Table
        db.run(`CREATE TABLE IF NOT EXISTS appointments (
            id TEXT PRIMARY KEY,
            doctorId TEXT,
            patientId TEXT,
            date TEXT,
            reason TEXT,
            status TEXT DEFAULT 'Pending',
            createdAt TEXT,
            FOREIGN KEY (doctorId) REFERENCES doctors(id) ON DELETE CASCADE,
            FOREIGN KEY (patientId) REFERENCES patients(id) ON DELETE CASCADE
        )`);

        // Settings Table (Single row)
        db.run(`CREATE TABLE IF NOT EXISTS settings (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            name TEXT,
            workingHoursStart TEXT,
            workingHoursEnd TEXT,
            breakStart TEXT,
            breakEnd TEXT,
            slotDuration INTEGER DEFAULT 30,
            defaultConsultationFee REAL DEFAULT 50.0,
            reschedulingFeePercent REAL DEFAULT 10.0,
            adminPassword TEXT
        )`);

        // Append-only column migrations for existing DBs
        const safeAlter = (sql) => db.run(sql, () => {});
        safeAlter("ALTER TABLE doctors ADD COLUMN consultation_fee REAL NOT NULL DEFAULT 50.0");
        safeAlter("ALTER TABLE settings ADD COLUMN breakStart TEXT");
        safeAlter("ALTER TABLE settings ADD COLUMN breakEnd TEXT");
        safeAlter("ALTER TABLE settings ADD COLUMN slotDuration INTEGER DEFAULT 30");
        safeAlter("ALTER TABLE settings ADD COLUMN defaultConsultationFee REAL DEFAULT 50.0");
        safeAlter("ALTER TABLE settings ADD COLUMN adminPassword TEXT");
        safeAlter("ALTER TABLE settings ADD COLUMN reschedulingFeePercent REAL DEFAULT 10.0");

        safeAlter("ALTER TABLE patients ADD COLUMN email TEXT");
        safeAlter("ALTER TABLE patients ADD COLUMN password TEXT");

        safeAlter("ALTER TABLE appointments ADD COLUMN payment_status TEXT NOT NULL DEFAULT 'unpaid'");
        safeAlter("ALTER TABLE appointments ADD COLUMN booking_status TEXT NOT NULL DEFAULT 'pending_payment'");
        safeAlter("ALTER TABLE appointments ADD COLUMN total_fee REAL NOT NULL DEFAULT 0.0");
        safeAlter("ALTER TABLE appointments ADD COLUMN amount_paid REAL NOT NULL DEFAULT 0.0");
        safeAlter("ALTER TABLE appointments ADD COLUMN previous_date TEXT");
        safeAlter("ALTER TABLE appointments ADD COLUMN change_status TEXT NOT NULL DEFAULT 'none'");
        safeAlter("ALTER TABLE appointments ADD COLUMN change_reason TEXT");
        safeAlter("ALTER TABLE appointments ADD COLUMN changed_by TEXT");
        safeAlter("ALTER TABLE appointments ADD COLUMN is_urgent INTEGER NOT NULL DEFAULT 0");
        safeAlter("ALTER TABLE appointments ADD COLUMN acknowledged_at TEXT");
        safeAlter("ALTER TABLE appointments ADD COLUMN refund_status TEXT NOT NULL DEFAULT 'none'");

        db.run(`CREATE TABLE IF NOT EXISTS payments (
            id TEXT PRIMARY KEY,
            appointment_id TEXT NOT NULL,
            user_id TEXT NOT NULL,
            stripe_payment_intent_id TEXT NOT NULL,
            stripe_charge_id TEXT,
            amount REAL NOT NULL,
            currency TEXT NOT NULL DEFAULT 'inr',
            payment_type TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'pending',
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            updated_at TEXT NOT NULL DEFAULT (datetime('now')),
            FOREIGN KEY (appointment_id) REFERENCES appointments(id) ON DELETE CASCADE
        )`);

        db.run(`CREATE TABLE IF NOT EXISTS slot_holds (
            id TEXT PRIMARY KEY,
            appointment_id TEXT NOT NULL UNIQUE,
            user_id TEXT NOT NULL,
            expires_at TEXT NOT NULL,
            pending_new_date TEXT,
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            FOREIGN KEY (appointment_id) REFERENCES appointments(id) ON DELETE CASCADE
        )`);
        safeAlter("ALTER TABLE slot_holds ADD COLUMN pending_new_date TEXT");

        db.run(`CREATE TABLE IF NOT EXISTS notifications (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            appointment_id TEXT,
            type TEXT NOT NULL,
            title TEXT NOT NULL,
            message TEXT NOT NULL,
            is_urgent INTEGER NOT NULL DEFAULT 0,
            is_read INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            FOREIGN KEY (appointment_id) REFERENCES appointments(id) ON DELETE CASCADE
        )`);

        // Indexes
        db.run('CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications(user_id, is_read)');
        db.run('CREATE INDEX IF NOT EXISTS idx_appointments_doctor_date ON appointments(doctorId, date)');
        db.run('CREATE INDEX IF NOT EXISTS idx_appointments_user ON appointments(patientId)');
        db.run('CREATE INDEX IF NOT EXISTS idx_appointments_status ON appointments(status)');

        // Seed default settings with hashed admin password
        db.get("SELECT id, adminPassword FROM settings WHERE id = 1", (err, row) => {
            if (!row) {
                const initialPassword = process.env.ADMIN_INITIAL_PASSWORD || 'admin';
                const hashed = hashPasswordSync(initialPassword);
                db.run(
                    `INSERT INTO settings (id, name, workingHoursStart, workingHoursEnd, breakStart, breakEnd, slotDuration, defaultConsultationFee, reschedulingFeePercent, adminPassword)
                     VALUES (1, 'MediCare Clinic', '09:00', '17:00', '13:00', '14:00', 30, 50.0, 10.0, ?)`,
                    [hashed]
                );
            } else if (row.adminPassword && !row.adminPassword.includes(':')) {
                // Upgrade legacy plaintext admin password to scrypt hash
                db.run("UPDATE settings SET adminPassword = ? WHERE id = 1", [hashPasswordSync(row.adminPassword)]);
            }
        });
    });
};

initDb();

module.exports = db;
