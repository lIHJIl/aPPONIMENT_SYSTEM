require('dotenv').config();
const express = require('express');
const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
const cors = require('cors');
const helmet = require('helmet');
const { v4: uuidv4 } = require('uuid');
const db = require('./db');
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');
const jwt = require('jsonwebtoken');

const morgan = require('morgan');
const { sendAppointmentEmail } = require('./services/mailer');

const JWT_SECRET = process.env.JWT_SECRET || 'aPPONIMENT_SYSTEM_SUPER_SECRET';

const app = express();
const PORT = process.env.PORT || 3000;

const paymentLimiter = rateLimit({ windowMs: 60 * 1000, max: 10 });

const requireAuth = (req, res, next) => {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ error: 'Unauthorized' });
    const token = authHeader.split(' ')[1];
    try {
        req.user = jwt.verify(token, JWT_SECRET);
        next();
    } catch {
        res.status(401).json({ error: 'Invalid or expired session. Please log in again.' });
    }
};

const requireAdmin = (req, res, next) => {
    if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
    next();
};

app.use(helmet());
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));
app.use(cors({
    origin: process.env.FRONTEND_URL || 'http://localhost:5173',
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
}));
// --- Stripe Webhook API (Must be before express.json) ---
app.post('/api/payments/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
    const sig = req.headers['stripe-signature'];
    let event;
    try {
        event = stripe.webhooks.constructEvent(req.body, sig, process.env.STRIPE_WEBHOOK_SECRET);
    } catch (err) {
        return res.status(400).send(`Webhook Error: ${err.message}`);
    }

    if (event.type === 'payment_intent.succeeded') {
        const paymentIntent = event.data.object;
        const { appointment_id, user_id, payment_type, new_date } = paymentIntent.metadata;
        const amount = paymentIntent.amount_received;

        db.serialize(() => {
            db.run(`UPDATE payments SET status = 'succeeded', stripe_charge_id = ? WHERE stripe_payment_intent_id = ?`,
                [paymentIntent.latest_charge, paymentIntent.id]);

            if (payment_type === 'reschedule_fee' && new_date) {
                completeRescheduleWithFee(appointment_id, new_date);
            } else {
                db.get(`SELECT total_fee, amount_paid, payment_status FROM appointments WHERE id = ?`, [appointment_id], (err, row) => {
                    if (row) {
                        const newAmountPaid = row.amount_paid + (amount / 100);
                        let newPaymentStatus = row.payment_status;
                        let newBookingStatus = 'confirmed';

                        if (payment_type === 'full' || newAmountPaid >= row.total_fee) {
                            newPaymentStatus = 'paid';
                        } else if (payment_type === 'partial') {
                            newPaymentStatus = 'partial';
                        }

                        db.run(`UPDATE appointments SET amount_paid = ?, payment_status = ?, booking_status = ? WHERE id = ?`,
                            [newAmountPaid, newPaymentStatus, newBookingStatus, appointment_id]);
                    }
                });

                db.run(`DELETE FROM slot_holds WHERE appointment_id = ?`, [appointment_id]);
            }
        });
    } else if (event.type === 'payment_intent.payment_failed') {
        const paymentIntent = event.data.object;
        db.run(`UPDATE payments SET status = 'failed' WHERE stripe_payment_intent_id = ?`, [paymentIntent.id]);
        console.error("Payment failed:", paymentIntent.last_payment_error?.message);
    }

    res.json({ received: true });
});

app.use(express.json());

// --- Appointment Change & Notification Helpers ---
const isUrgentChange = (dateStr) => {
    if (!dateStr) return 0;
    const target = new Date(dateStr);
    if (isNaN(target.getTime())) return 0;
    const now = new Date();
    const diffMs = target.getTime() - now.getTime();
    const sameDay = target.toDateString() === now.toDateString();
    return (sameDay || (diffMs <= 2 * 60 * 60 * 1000 && diffMs >= -60 * 60 * 1000)) ? 1 : 0;
};

const isWithin24Hours = (dateStr) => {
    const target = new Date(dateStr);
    if (isNaN(target.getTime())) return false;
    return (target.getTime() - Date.now()) <= 24 * 60 * 60 * 1000;
};

const formatDisplayDate = (dateStr) => {
    const d = new Date(dateStr);
    return isNaN(d.getTime()) ? dateStr : d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
};

const createNotificationAndEmail = ({ userId, appointmentId, type, title, message, isUrgent = 0 }) => {
    const notifId = uuidv4();
    db.run(
        `INSERT INTO notifications (id, user_id, appointment_id, type, title, message, is_urgent, is_read) VALUES (?, ?, ?, ?, ?, ?, ?, 0)`,
        [notifId, userId, appointmentId, type, title, message, isUrgent ? 1 : 0]
    );

    db.get(`SELECT name, email FROM patients WHERE id = ?`, [userId], (err, patient) => {
        if (!err && patient && patient.email) {
            const subject = isUrgent ? `[URGENT] ${title}` : title;
            const text = `Hello ${patient.name || 'Patient'},\n\n${message}\n\nPlease log in to MediCare Clinic to view or respond to your appointment.\n`;
            sendAppointmentEmail({ to: patient.email, subject, text });
        }
    });
};

const completeRescheduleWithFee = (appointmentId, newDate) => {
    db.get(`SELECT * FROM appointments WHERE id = ?`, [appointmentId], (err, apt) => {
        if (err || !apt || apt.date === newDate) return;
        const nowIso = new Date().toISOString();
        db.run(
            `UPDATE appointments SET previous_date = ?, date = ?, changed_by = 'patient', change_status = 'acknowledged', acknowledged_at = ?, is_urgent = 0 WHERE id = ?`,
            [apt.date, newDate, nowIso, appointmentId],
            () => {
                db.run(`DELETE FROM slot_holds WHERE appointment_id = ?`, [appointmentId]);
                createNotificationAndEmail({
                    userId: apt.patientId,
                    appointmentId,
                    type: 'rescheduled',
                    title: 'Appointment Rescheduled',
                    message: `Your appointment has been rescheduled from ${formatDisplayDate(apt.date)} to ${formatDisplayDate(newDate)} (rescheduling fee paid).`,
                    isUrgent: 0
                });
            }
        );
    });
};

// --- Security Helpers ---
const hashPassword = (password) => {
    return new Promise((resolve, reject) => {
        const salt = crypto.randomBytes(16).toString('hex');
        crypto.scrypt(password, salt, 64, (err, derivedKey) => {
            if (err) reject(err);
            resolve(salt + ":" + derivedKey.toString('hex'));
        });
    });
};

const verifyPassword = (password, hash) => {
    return new Promise((resolve, reject) => {
        const [salt, key] = hash.split(':');
        crypto.scrypt(password, salt, 64, (err, derivedKey) => {
            if (err) reject(err);
            resolve(key === derivedKey.toString('hex'));
        });
    });
};

// --- Doctors API ---
app.get('/api/doctors', (req, res) => {
    db.all("SELECT * FROM doctors", [], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

app.post('/api/doctors', requireAuth, requireAdmin, (req, res) => {
    const { name, specialty, experience, image, consultation_fee } = req.body;
    const id = uuidv4();
    const fee = consultation_fee != null ? consultation_fee : 50.0;
    db.run(`INSERT INTO doctors (id, name, specialty, experience, image, consultation_fee) VALUES (?, ?, ?, ?, ?, ?)`,
        [id, name, specialty, experience, image, fee],
        function (err) {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ id, name, specialty, experience, image, consultation_fee: fee });
        }
    );
});

app.put('/api/doctors/:id', requireAuth, requireAdmin, (req, res) => {
    const { name, specialty, experience, image, consultation_fee } = req.body;
    const fee = consultation_fee != null ? consultation_fee : 50.0;
    db.run(`UPDATE doctors SET name = ?, specialty = ?, experience = ?, image = ?, consultation_fee = ? WHERE id = ?`,
        [name, specialty, experience, image, fee, req.params.id],
        function (err) {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ id: req.params.id, name, specialty, experience, image, consultation_fee: fee });
        }
    );
});

app.delete('/api/doctors/:id', requireAuth, requireAdmin, (req, res) => {
    // Cascade delete appointments first
    db.run("DELETE FROM appointments WHERE doctorId = ?", [req.params.id], (err) => {
        if (err) console.error("Error cascading delete:", err);

        db.run("DELETE FROM doctors WHERE id = ?", req.params.id, function (err) {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ message: "Deleted" });
        });
    });
});

// --- Patients API ---
app.get('/api/patients', (req, res) => {
    db.all("SELECT * FROM patients", [], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        // Don't send passwords
        const safeRows = rows.map(({ password, ...rest }) => rest);
        res.json(safeRows);
    });
});

app.post('/api/patients', async (req, res) => {
    const { name, age, phone, history, email, password } = req.body;
    const id = uuidv4();

    try {
        const hashedPassword = await hashPassword(password || 'password123'); // Fallback if missing

        db.run(`INSERT INTO patients (id, name, age, phone, history, email, password) VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [id, name, age, phone, history, email, hashedPassword],
            function (err) {
                if (err) return res.status(500).json({ error: err.message });
                res.json({ id, name, age, phone, history, email });
            }
        );
    } catch (e) {
        res.status(500).json({ error: "Password hashing failed" });
    }
});

app.put('/api/patients/:id', (req, res) => {
    const { name, age, phone, history, email } = req.body;
    db.run(`UPDATE patients SET name = ?, age = ?, phone = ?, history = ?, email = ? WHERE id = ?`,
        [name, age, phone, history, email, req.params.id],
        function (err) {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ id: req.params.id, name, age, phone, history, email });
        }
    );
});

app.delete('/api/patients/:id', requireAuth, requireAdmin, (req, res) => {
    // Cascade delete appointments
    db.run("DELETE FROM appointments WHERE patientId = ?", [req.params.id], (err) => {
        db.run("DELETE FROM patients WHERE id = ?", req.params.id, function (err) {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ message: "Deleted" });
        });
    });
});

// --- Auth API ---
app.post('/api/login/patient', (req, res) => {
    const { email, password } = req.body;
    db.get("SELECT * FROM patients WHERE email = ? OR phone = ?", [email, email], async (err, row) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!row) return res.status(401).json({ error: "Patient not found" });

        if (!row.password) {
            // Unmigrated legacy account - this shouldn't happen after migration script but good safety
            return res.status(401).json({ error: "Account needs migration. Contact admin." });
        }

        try {
            const isValid = await verifyPassword(password, row.password);
            if (isValid) {
                const { password, ...safeUser } = row;
                const token = jwt.sign({ id: row.id, role: 'patient' }, JWT_SECRET, { expiresIn: '7d' });
                res.json({ success: true, user: safeUser, token });
            } else {
                res.status(401).json({ error: "Invalid credentials" });
            }
        } catch (e) {
            res.status(500).json({ error: "Verification error" });
        }
    });
});

// --- Appointments API ---
app.get('/api/appointments', (req, res) => {
    db.all("SELECT * FROM appointments", [], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

app.post('/api/appointments', requireAuth, (req, res) => {
    const { doctorId, patientId, date, reason } = req.body;

    if (!doctorId || !patientId || !date) {
        return res.status(400).json({ error: 'doctorId, patientId, and date are required.' });
    }

    if (isNaN(new Date(date).getTime())) {
        return res.status(400).json({ error: 'Invalid date format.' });
    }

    db.serialize(() => {
        db.run("BEGIN IMMEDIATE", (err) => {
            if (err) return res.status(500).json({ error: 'System busy, please try again.' });
            
            db.get("SELECT * FROM appointments WHERE doctorId = ? AND date = ? AND status != 'Cancelled'", [doctorId, date], (err, row) => {
                if (err) { db.run("ROLLBACK"); return res.status(500).json({ error: err.message }); }
                if (row) { db.run("ROLLBACK"); return res.status(409).json({ error: "This slot is already booked." }); }

                db.get("SELECT defaultConsultationFee FROM settings WHERE id = 1", (err, settingsRow) => {
                    const fallbackFee = settingsRow && settingsRow.defaultConsultationFee != null ? settingsRow.defaultConsultationFee : 50.0;
                    
                    db.get("SELECT consultation_fee FROM doctors WHERE id = ?", [doctorId], (err, doctor) => {
                        if (err) { db.run("ROLLBACK"); return res.status(500).json({ error: err.message }); }
                        const totalFee = doctor && doctor.consultation_fee != null ? doctor.consultation_fee : fallbackFee;

                        const id = uuidv4();
                        const createdAt = new Date().toISOString();
                        const expiresAt = new Date(Date.now() + 10 * 60000).toISOString();
                        const status = 'Pending';

                        db.run(`INSERT INTO appointments (id, doctorId, patientId, date, reason, status, createdAt, booking_status, payment_status, total_fee, amount_paid) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending_payment', 'unpaid', ?, 0.0)`,
                            [id, doctorId, patientId, date, reason, status, createdAt, totalFee],
                            function (err) {
                                if (err) { db.run("ROLLBACK"); return res.status(500).json({ error: err.message }); }
                                
                                const holdId = uuidv4();
                                db.run(`INSERT INTO slot_holds (id, appointment_id, user_id, expires_at) VALUES (?, ?, ?, ?)`,
                                    [holdId, id, patientId, expiresAt],
                                    (err) => {
                                        if (err) { db.run("ROLLBACK"); return res.status(500).json({ error: err.message }); }
                                        db.run("COMMIT", (err) => {
                                            if (err) { db.run("ROLLBACK"); return res.status(500).json({ error: err.message }); }
                                            res.json({ id, doctorId, patientId, date, reason, status, createdAt, total_fee: totalFee });
                                        });
                                    }
                                );
                            }
                        );
                    });
                });
            });
        });
    });
});

app.use('/api/payments', paymentLimiter);

app.post('/api/payments/create-intent', requireAuth, (req, res) => {
    const { appointment_id, payment_type, amount, user_id } = req.body;

    if (!user_id) return res.status(401).json({ error: "Unauthorized" });

    db.get("SELECT * FROM appointments WHERE id = ? AND patientId = ?", [appointment_id, user_id], async (err, appointment) => {
        if (err || !appointment) return res.status(404).json({ error: "Appointment not found." });

        if (appointment.booking_status !== 'pending_payment') {
            return res.status(400).json({ error: `Cannot pay for appointment in status: ${appointment.booking_status}` });
        }

        db.get("SELECT * FROM slot_holds WHERE appointment_id = ?", [appointment_id], async (err, hold) => {
            if (err) return res.status(500).json({ error: err.message });
            
            if (!hold || new Date() > new Date(hold.expires_at)) {
                return res.status(410).json({ error: "Payment window expired. Please rebook." });
            }

            const totalCents = Math.round(appointment.total_fee * 100);
            if (payment_type === 'full' && amount !== totalCents) {
                return res.status(400).json({ error: "Amount must be in full." });
            } else if (payment_type === 'partial') {
                const minCents = Math.round(appointment.total_fee * 20); // 20%
                if (amount < minCents || amount >= totalCents) {
                    return res.status(400).json({ error: "Invalid partial payment amount." });
                }
            }

            try {
                const paymentIntent = await stripe.paymentIntents.create({
                    amount: amount,
                    currency: 'inr',
                    metadata: { appointment_id, user_id, payment_type }
                });

                const paymentId = uuidv4();
                db.run(`INSERT INTO payments (id, appointment_id, user_id, stripe_payment_intent_id, amount, payment_type) VALUES (?, ?, ?, ?, ?, ?)`,
                    [paymentId, appointment_id, user_id, paymentIntent.id, amount / 100, payment_type],
                    (err) => {
                        if (err) return res.status(500).json({ error: err.message });
                        res.json({ client_secret: paymentIntent.client_secret, payment_id: paymentId });
                    }
                );
            } catch (e) {
                res.status(500).json({ error: e.message });
            }
        });
    });
});

app.post('/api/payments/pay-remainder', requireAuth, (req, res) => {
    const { appointment_id, user_id } = req.body;

    if (!user_id) return res.status(401).json({ error: "Unauthorized" });

    db.get("SELECT * FROM appointments WHERE id = ? AND patientId = ?", [appointment_id, user_id], async (err, appointment) => {
        if (err || !appointment) return res.status(404).json({ error: "Appointment not found." });

        if (appointment.payment_status !== 'partial') {
            return res.status(400).json({ error: "Appointment is not partially paid." });
        }

        const balanceDueCents = Math.round((appointment.total_fee - appointment.amount_paid) * 100);
        if (balanceDueCents <= 0) {
            return res.status(400).json({ error: "No balance due." });
        }

        try {
            const paymentIntent = await stripe.paymentIntents.create({
                amount: balanceDueCents,
                currency: 'inr',
                metadata: { appointment_id, user_id, payment_type: 'remainder' }
            });

            const paymentId = uuidv4();
            db.run(`INSERT INTO payments (id, appointment_id, user_id, stripe_payment_intent_id, amount, payment_type) VALUES (?, ?, ?, ?, ?, ?)`,
                [paymentId, appointment_id, user_id, paymentIntent.id, balanceDueCents / 100, 'remainder'],
                (err) => {
                    if (err) return res.status(500).json({ error: err.message });
                    res.json({ client_secret: paymentIntent.client_secret, payment_id: paymentId });
                }
            );
        } catch (e) {
            res.status(500).json({ error: e.message });
        }
    });
});

app.post('/api/payments/create-reschedule-intent', requireAuth, (req, res) => {
    const { appointment_id } = req.body;
    const userId = req.user.id;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    db.get("SELECT * FROM appointments WHERE id = ? AND patientId = ?", [appointment_id, userId], (err, appointment) => {
        if (err || !appointment) return res.status(404).json({ error: 'Appointment not found.' });
        if (appointment.booking_status !== 'confirmed' || appointment.status !== 'Pending') {
            return res.status(400).json({ error: 'Only confirmed pending appointments can be rescheduled.' });
        }

        db.get("SELECT * FROM slot_holds WHERE appointment_id = ?", [appointment_id], (err, hold) => {
            if (err) return res.status(500).json({ error: err.message });
            if (!hold || !hold.pending_new_date || new Date() > new Date(hold.expires_at)) {
                return res.status(410).json({ error: 'Reschedule hold expired. Please select a slot again.' });
            }

            db.get("SELECT defaultConsultationFee, reschedulingFeePercent FROM settings WHERE id = 1", (err, settingsRow) => {
                const feePercent = settingsRow?.reschedulingFeePercent != null ? settingsRow.reschedulingFeePercent : 10;
                db.get("SELECT consultation_fee FROM doctors WHERE id = ?", [appointment.doctorId], async (err, doctor) => {
                    const baseFee = doctor?.consultation_fee ?? appointment.total_fee ?? settingsRow?.defaultConsultationFee ?? 50;
                    const feeAmount = Math.max(1, Math.round((baseFee * (feePercent / 100)) * 100) / 100);
                    const amountCents = Math.round(feeAmount * 100);

                    try {
                        const paymentIntent = await stripe.paymentIntents.create({
                            amount: amountCents,
                            currency: 'inr',
                            metadata: {
                                appointment_id,
                                user_id: userId,
                                payment_type: 'reschedule_fee',
                                new_date: hold.pending_new_date
                            }
                        });

                        const paymentId = uuidv4();
                        db.run(
                            `INSERT INTO payments (id, appointment_id, user_id, stripe_payment_intent_id, amount, payment_type) VALUES (?, ?, ?, ?, ?, 'reschedule_fee')`,
                            [paymentId, appointment_id, userId, paymentIntent.id, feeAmount],
                            (err) => {
                                if (err) return res.status(500).json({ error: err.message });
                                res.json({ client_secret: paymentIntent.client_secret, payment_id: paymentId, fee_amount: feeAmount, new_date: hold.pending_new_date });
                            }
                        );
                    } catch (e) {
                        res.status(500).json({ error: e.message });
                    }
                });
            });
        });
    });
});

app.post('/api/payments/confirm-reschedule', requireAuth, async (req, res) => {
    const { appointment_id, payment_intent_id } = req.body;
    if (!appointment_id || !payment_intent_id) {
        return res.status(400).json({ error: 'appointment_id and payment_intent_id are required.' });
    }
    try {
        const pi = await stripe.paymentIntents.retrieve(payment_intent_id);
        if (pi.status !== 'succeeded' || pi.metadata?.appointment_id !== appointment_id || pi.metadata?.payment_type !== 'reschedule_fee') {
            return res.status(400).json({ error: 'Payment not completed or mismatched.' });
        }
        db.run(`UPDATE payments SET status = 'succeeded', stripe_charge_id = ? WHERE stripe_payment_intent_id = ?`, [pi.latest_charge, pi.id]);
        completeRescheduleWithFee(appointment_id, pi.metadata.new_date);
        res.json({ success: true, new_date: pi.metadata.new_date });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.get('/api/appointments/:id/payment', (req, res) => {
    db.get("SELECT * FROM appointments WHERE id = ?", [req.params.id], (err, appointment) => {
        if (err || !appointment) return res.status(404).json({ error: "Not found" });
        
        db.all("SELECT * FROM payments WHERE appointment_id = ?", [req.params.id], (err, payments) => {
            if (err) return res.status(500).json({ error: err.message });
            
            res.json({
                appointment_id: appointment.id,
                booking_status: appointment.booking_status,
                payment_status: appointment.payment_status,
                total_fee: appointment.total_fee,
                amount_paid: appointment.amount_paid,
                balance_due: appointment.total_fee - appointment.amount_paid,
                payments
            });
        });
    });
});

app.put('/api/appointments/:id/status', requireAuth, (req, res) => {
    const { status, reason } = req.body;
    const aptId = req.params.id;

    db.get(`SELECT * FROM appointments WHERE id = ?`, [aptId], (err, apt) => {
        if (err || !apt) return res.status(404).json({ error: 'Appointment not found.' });
        if (req.user.role !== 'admin' && apt.patientId !== req.user.id) {
            return res.status(403).json({ error: 'Forbidden' });
        }

        if (req.user.role === 'admin' && status === 'Cancelled' && apt.booking_status === 'confirmed') {
            const urgent = isUrgentChange(apt.date);
            db.run(
                `UPDATE appointments SET status = 'Cancelled', booking_status = 'cancelled', changed_by = 'admin', change_status = 'pending_patient_response', change_reason = ?, is_urgent = ?, acknowledged_at = NULL WHERE id = ?`,
                [reason || 'Cancelled by clinic staff', urgent, aptId],
                function (err) {
                    if (err) return res.status(500).json({ error: err.message });
                    createNotificationAndEmail({
                        userId: apt.patientId,
                        appointmentId: aptId,
                        type: 'cancelled',
                        title: 'Confirmed Appointment Cancelled',
                        message: `Your confirmed appointment on ${formatDisplayDate(apt.date)} was cancelled by the clinic.${reason ? ` Reason: ${reason}` : ''} Please acknowledge and check refund eligibility.`,
                        isUrgent: urgent
                    });
                    res.json({ id: aptId, status, booking_status: 'cancelled', change_status: 'pending_patient_response', is_urgent: urgent });
                }
            );
            return;
        }

        db.run(`UPDATE appointments SET status = ? WHERE id = ?`,
            [status, aptId],
            function (err) {
                if (err) return res.status(500).json({ error: err.message });
                res.json({ id: aptId, status });
            }
        );
    });
});

app.put('/api/appointments/:id/reschedule', requireAuth, (req, res) => {
    const { newDate, reason } = req.body;
    const aptId = req.params.id;
    if (!newDate || isNaN(new Date(newDate).getTime())) {
        return res.status(400).json({ error: 'Valid newDate is required.' });
    }

    db.get(`SELECT * FROM appointments WHERE id = ?`, [aptId], (err, apt) => {
        if (err || !apt) return res.status(404).json({ error: 'Appointment not found.' });

        const isAdmin = req.user.role === 'admin';
        if (!isAdmin && apt.patientId !== req.user.id) {
            return res.status(403).json({ error: 'Forbidden' });
        }
        if (apt.status === 'Cancelled' || apt.status === 'Completed') {
            return res.status(400).json({ error: `Cannot reschedule a ${apt.status} appointment.` });
        }
        if (!isAdmin && apt.booking_status !== 'confirmed') {
            return res.status(400).json({ error: 'Only confirmed appointments can be rescheduled.' });
        }
        if (apt.date === newDate) {
            return res.status(400).json({ error: 'New slot must be different from current slot.' });
        }

        // Check slot availability
        db.get(
            `SELECT id FROM appointments WHERE doctorId = ? AND date = ? AND status != 'Cancelled' AND id != ?`,
            [apt.doctorId, newDate, aptId],
            (err, conflict) => {
                if (err) return res.status(500).json({ error: err.message });
                if (conflict) return res.status(409).json({ error: 'Selected time slot is already booked.' });

                if (isAdmin) {
                    const urgent = isUrgentChange(apt.date);
                    db.run(
                        `UPDATE appointments SET previous_date = ?, date = ?, changed_by = 'admin', change_status = 'pending_patient_response', change_reason = ?, is_urgent = ?, acknowledged_at = NULL WHERE id = ?`,
                        [apt.date, newDate, reason || 'Rescheduled by clinic staff', urgent, aptId],
                        (err) => {
                            if (err) return res.status(500).json({ error: err.message });
                            createNotificationAndEmail({
                                userId: apt.patientId,
                                appointmentId: aptId,
                                type: 'rescheduled',
                                title: 'Confirmed Appointment Rescheduled',
                                message: `Your appointment originally scheduled for ${formatDisplayDate(apt.date)} has been moved to ${formatDisplayDate(newDate)}.${reason ? ` Reason: ${reason}` : ''} Please accept the new time or cancel before travelling.`,
                                isUrgent: urgent
                            });
                            res.json({
                                id: aptId,
                                date: newDate,
                                previous_date: apt.date,
                                change_status: 'pending_patient_response',
                                is_urgent: urgent,
                                changed_by: 'admin'
                            });
                        }
                    );
                    return;
                }

                // Patient self-reschedule: enforce 24-hour fee rule server-side
                if (!isWithin24Hours(apt.date)) {
                    const nowIso = new Date().toISOString();
                    db.run(
                        `UPDATE appointments SET previous_date = ?, date = ?, changed_by = 'patient', change_status = 'acknowledged', change_reason = ?, is_urgent = 0, acknowledged_at = ? WHERE id = ?`,
                        [apt.date, newDate, reason || 'Rescheduled by patient (>24h free)', nowIso, aptId],
                        (err) => {
                            if (err) return res.status(500).json({ error: err.message });
                            createNotificationAndEmail({
                                userId: apt.patientId,
                                appointmentId: aptId,
                                type: 'rescheduled',
                                title: 'Appointment Rescheduled',
                                message: `Your appointment has been rescheduled from ${formatDisplayDate(apt.date)} to ${formatDisplayDate(newDate)} at no charge.`,
                                isUrgent: 0
                            });
                            res.json({ id: aptId, date: newDate, previous_date: apt.date, requiresFee: false });
                        }
                    );
                    return;
                }

                // Within 24h -> compute 10% (or configured %) of doctor's consultation_fee and hold slot
                db.get("SELECT defaultConsultationFee, reschedulingFeePercent FROM settings WHERE id = 1", (err, settingsRow) => {
                    const feePercent = settingsRow?.reschedulingFeePercent != null ? settingsRow.reschedulingFeePercent : 10;
                    db.get("SELECT consultation_fee FROM doctors WHERE id = ?", [apt.doctorId], (err, doctor) => {
                        const baseFee = doctor?.consultation_fee ?? apt.total_fee ?? settingsRow?.defaultConsultationFee ?? 50;
                        const feeAmount = Math.max(1, Math.round((baseFee * (feePercent / 100)) * 100) / 100);
                        const expiresAt = new Date(Date.now() + 10 * 60000).toISOString();
                        const holdId = uuidv4();

                        db.run(
                            `INSERT INTO slot_holds (id, appointment_id, user_id, expires_at, pending_new_date)
                             VALUES (?, ?, ?, ?, ?)
                             ON CONFLICT(appointment_id) DO UPDATE SET expires_at = excluded.expires_at, pending_new_date = excluded.pending_new_date`,
                            [holdId, aptId, req.user.id, expiresAt, newDate],
                            (err) => {
                                if (err) return res.status(500).json({ error: err.message });
                                res.json({ requiresFee: true, feeAmount, feePercent, newDate, expiresAt });
                            }
                        );
                    });
                });
            }
        );
    });
});

app.post('/api/appointments/:id/acknowledge', requireAuth, (req, res) => {
    const aptId = req.params.id;
    db.get(`SELECT * FROM appointments WHERE id = ?`, [aptId], (err, apt) => {
        if (err || !apt) return res.status(404).json({ error: 'Appointment not found.' });
        if (apt.patientId !== req.user.id && req.user.role !== 'admin') {
            return res.status(403).json({ error: 'Forbidden' });
        }
        const nowIso = new Date().toISOString();
        db.serialize(() => {
            db.run(`UPDATE appointments SET change_status = 'acknowledged', acknowledged_at = ? WHERE id = ?`, [nowIso, aptId]);
            db.run(`UPDATE notifications SET is_read = 1 WHERE appointment_id = ? AND user_id = ?`, [aptId, apt.patientId]);
            res.json({ id: aptId, change_status: 'acknowledged', acknowledged_at: nowIso });
        });
    });
});

app.post('/api/appointments/:id/patient-cancel', requireAuth, (req, res) => {
    const aptId = req.params.id;
    db.get(`SELECT * FROM appointments WHERE id = ?`, [aptId], (err, apt) => {
        if (err || !apt) return res.status(404).json({ error: 'Appointment not found.' });
        if (apt.patientId !== req.user.id && req.user.role !== 'admin') {
            return res.status(403).json({ error: 'Forbidden' });
        }
        const nowIso = new Date().toISOString();
        const refundStatus = apt.amount_paid > 0 ? 'requested' : 'none';
        db.serialize(() => {
            db.run(
                `UPDATE appointments SET status = 'Cancelled', booking_status = 'cancelled', change_status = 'acknowledged', acknowledged_at = ?, refund_status = ? WHERE id = ?`,
                [nowIso, refundStatus, aptId]
            );
            db.run(`UPDATE notifications SET is_read = 1 WHERE appointment_id = ? AND user_id = ?`, [aptId, apt.patientId]);
            res.json({ id: aptId, status: 'Cancelled', booking_status: 'cancelled', refund_status: refundStatus });
        });
    });
});

// --- Notifications API ---
app.get('/api/notifications', requireAuth, (req, res) => {
    const userId = req.user.role === 'admin' && req.query.user_id ? req.query.user_id : req.user.id;
    if (!userId) return res.json([]);
    db.all(
        `SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`,
        [userId],
        (err, rows) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json(rows || []);
        }
    );
});

app.put('/api/notifications/:id/read', requireAuth, (req, res) => {
    db.run(
        `UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?`,
        [req.params.id, req.user.id],
        function (err) {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ id: req.params.id, is_read: 1 });
        }
    );
});

app.put('/api/notifications/read-all', requireAuth, (req, res) => {
    db.run(
        `UPDATE notifications SET is_read = 1 WHERE user_id = ?`,
        [req.user.id],
        function (err) {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ success: true });
        }
    );
});

// Admin Refund Endpoint
app.post('/api/admin/payments/:id/refund', requireAuth, requireAdmin, async (req, res) => {
    const paymentId = req.params.id;
    
    db.get(`SELECT * FROM payments WHERE id = ?`, [paymentId], async (err, payment) => {
        if (err || !payment) return res.status(404).json({ error: "Payment not found" });
        if (payment.status === 'refunded') return res.status(400).json({ error: "Already refunded" });

        try {
            const refund = await stripe.refunds.create({
                payment_intent: payment.stripe_payment_intent_id
            });

            db.serialize(() => {
                db.run(`UPDATE payments SET status = 'refunded' WHERE id = ?`, [paymentId]);

                db.get(`SELECT * FROM appointments WHERE id = ?`, [payment.appointment_id], (err, row) => {
                    if (row) {
                        const newAmountPaid = Math.max(0, row.amount_paid - payment.amount);
                        let newPaymentStatus = newAmountPaid >= row.total_fee ? 'paid' : (newAmountPaid > 0 ? 'partial' : 'unpaid');
                        
                        db.run(`UPDATE appointments SET amount_paid = ?, payment_status = ?, refund_status = 'refunded' WHERE id = ?`, 
                            [newAmountPaid, newPaymentStatus, payment.appointment_id]);
                    }
                });
            });

            res.json({ success: true, refund });
        } catch (e) {
            res.status(500).json({ error: e.message });
        }
    });
});

app.delete('/api/appointments/:id', requireAuth, (req, res) => {
    const { id } = req.params;
    const { user_id } = req.query; // Secure verification from frontend
    
    db.serialize(() => {
        if (user_id) {
            db.run(`DELETE FROM appointments WHERE id = ? AND patientId = ?`, [id, user_id], function(err) {
                if (err) return res.status(500).json({ error: err.message });
                db.run(`DELETE FROM slot_holds WHERE appointment_id = ?`, [id]);
                res.json({ message: "Deleted" });
            });
        } else {
             // Admin delete fallback
             db.run(`DELETE FROM appointments WHERE id = ?`, [id], function(err) {
                if (err) return res.status(500).json({ error: err.message });
                db.run(`DELETE FROM slot_holds WHERE appointment_id = ?`, [id]);
                res.json({ message: "Deleted" });
            });
        }
    });
});

// Slot Hold Expiry Cleanup Job - runs every 5 minutes
setInterval(() => {
    const now = new Date().toISOString();
    db.all(`SELECT appointment_id FROM slot_holds WHERE expires_at < ?`, [now], (err, rows) => {
        if (err || !rows) return;
        rows.forEach(hold => {
            db.serialize(() => {
                db.run(`DELETE FROM slot_holds WHERE appointment_id = ?`, [hold.appointment_id]);
                db.run(`UPDATE appointments SET booking_status = 'cancelled' WHERE id = ? AND booking_status = 'pending_payment'`, [hold.appointment_id]);
            });
        });
    });
}, 5 * 60 * 1000);

// --- Settings API ---
app.get('/api/settings', (req, res) => {
    db.get("SELECT name, workingHoursStart, workingHoursEnd, breakStart, breakEnd, slotDuration, defaultConsultationFee, reschedulingFeePercent FROM settings WHERE id = 1", (err, row) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(row);
    });
});

app.put('/api/settings', requireAuth, requireAdmin, (req, res) => {
    const { name, workingHoursStart, workingHoursEnd, breakStart, breakEnd, slotDuration, defaultConsultationFee, reschedulingFeePercent } = req.body;
    const feePct = reschedulingFeePercent != null ? Number(reschedulingFeePercent) : 10;
    db.run(`UPDATE settings SET name = ?, workingHoursStart = ?, workingHoursEnd = ?, breakStart = ?, breakEnd = ?, slotDuration = ?, defaultConsultationFee = ?, reschedulingFeePercent = ? WHERE id = 1`,
        [name, workingHoursStart, workingHoursEnd, breakStart, breakEnd, slotDuration, defaultConsultationFee, feePct],
        function (err) {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ name, workingHoursStart, workingHoursEnd, breakStart, breakEnd, slotDuration, defaultConsultationFee, reschedulingFeePercent: feePct });
        }
    );
});

app.post('/api/admin/verify', (req, res) => {
    const { password } = req.body;
    db.get("SELECT adminPassword FROM settings WHERE id = 1", async (err, row) => {
        if (err) return res.status(500).json({ error: err.message });

        if (row && row.adminPassword) {
            try {
                // Check if it's hashed (contains :)
                if (row.adminPassword.includes(':')) {
                    const isValid = await verifyPassword(password, row.adminPassword);
                    if (isValid) {
                        const token = jwt.sign({ role: 'admin' }, JWT_SECRET, { expiresIn: '1d' });
                        return res.json({ success: true, token });
                    }
                } else {
                    // Fallback for legacy plain text (before restart maybe?)
                    if (row.adminPassword === password) {
                        const token = jwt.sign({ role: 'admin' }, JWT_SECRET, { expiresIn: '1d' });
                        return res.json({ success: true, token });
                    }
                }
            } catch (e) { console.error(e); }
        }

        res.status(401).json({ success: false, error: 'Invalid password' });
    });
});

app.put('/api/admin/password', requireAuth, requireAdmin, async (req, res) => {
    const { newPassword } = req.body;
    try {
        const hashed = await hashPassword(newPassword);
        db.run("UPDATE settings SET adminPassword = ? WHERE id = 1", [hashed], function (err) {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ success: true });
        });
    } catch (e) {
        res.status(500).json({ error: "Hashing failed" });
    }
});

app.use((req, res) => {
    res.status(404).json({ error: `Route ${req.method} ${req.url} not found.` });
});

app.use((err, req, res, next) => {
    console.error(`[${new Date().toISOString()}] ${req.method} ${req.url}`, err.message);
    res.status(err.status || 500).json({
        error: process.env.NODE_ENV === 'production' ? 'An unexpected error occurred.' : err.message
    });
});

app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});
