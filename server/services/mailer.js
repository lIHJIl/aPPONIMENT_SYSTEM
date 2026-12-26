const nodemailer = require('nodemailer');

let cachedTransporter = null;

/**
 * Returns a cached Nodemailer transporter using Ethereal test credentials
 * (zero SMTP config required for prototype). Falls back to null if offline.
 */
async function getTransporter() {
    if (cachedTransporter) return cachedTransporter;

    if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
        cachedTransporter = nodemailer.createTransport({
            host: process.env.SMTP_HOST,
            port: Number(process.env.SMTP_PORT || 587),
            secure: process.env.SMTP_SECURE === 'true',
            auth: {
                user: process.env.SMTP_USER,
                pass: process.env.SMTP_PASS
            }
        });
        return cachedTransporter;
    }

    try {
        const testAccount = await nodemailer.createTestAccount();
        cachedTransporter = nodemailer.createTransport({
            host: 'smtp.ethereal.email',
            port: 587,
            secure: false,
            auth: {
                user: testAccount.user,
                pass: testAccount.pass
            }
        });
        console.log(`[Mailer] Prototype Ethereal account ready: ${testAccount.user}`);
        return cachedTransporter;
    } catch (err) {
        console.warn('[Mailer] Ethereal unavailable (offline?); falling back to console logging:', err.message);
        return null;
    }
}

/**
 * Sends an appointment change/confirmation email. Never throws so API
 * mutations succeed even when email delivery is unavailable.
 */
async function sendAppointmentEmail({ to, subject, text, html }) {
    if (!to) {
        console.log(`[Mailer] Skipped email (no recipient): ${subject}`);
        return { sent: false, reason: 'no_recipient' };
    }

    try {
        const transporter = await getTransporter();
        if (!transporter) {
            console.log(`\n[Mailer Fallback] To: ${to}\nSubject: ${subject}\nBody: ${text}\n`);
            return { sent: false, fallback: 'console' };
        }

        const info = await transporter.sendMail({
            from: process.env.SMTP_FROM || '"MediCare Clinic" <noreply@medicare-clinic.local>',
            to,
            subject,
            text,
            html: html || `<p>${text.replace(/\n/g, '<br/>')}</p>`
        });

        const previewUrl = nodemailer.getTestMessageUrl(info);
        if (previewUrl) {
            console.log(`[Mailer] Email sent to ${to} | Preview: ${previewUrl}`);
        } else {
            console.log(`[Mailer] Email sent to ${to} | MessageId: ${info.messageId}`);
        }
        return { sent: true, messageId: info.messageId, previewUrl: previewUrl || null };
    } catch (err) {
        console.warn(`[Mailer] Failed to send to ${to} (${subject}):`, err.message);
        console.log(`[Mailer Fallback] To: ${to} | Subject: ${subject} | Body: ${text}`);
        return { sent: false, error: err.message };
    }
}

module.exports = { sendAppointmentEmail };
