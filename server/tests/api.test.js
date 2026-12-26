const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const testDbFile = path.resolve(__dirname, '../test-clinic.db');
process.env.DB_PATH = './test-clinic.db';
process.env.JWT_SECRET = 'test_jwt_secret_for_integration';
process.env.ADMIN_INITIAL_PASSWORD = 'admin';
process.env.STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY || 'sk_test_dummy_for_integration';
process.env.NODE_ENV = 'test';

const app = require('../index');
const db = require('../db');

let server;
let baseUrl;

const reqJson = async (urlPath, { method = 'GET', token, body } = {}) => {
    const headers = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(`${baseUrl}${urlPath}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
};

describe('MediCare API Integration & Security Tests', () => {
    let adminToken;
    let patientAToken;
    let patientAId;
    let patientBToken;
    let doctorId;
    let urgentAptId;
    let futureAptId;

    before(async () => {
        // Wait until initDb() has seeded the settings row
        for (let i = 0; i < 30; i++) {
            const row = await new Promise((resolve) => db.get('SELECT id FROM settings WHERE id = 1', (_, r) => resolve(r)));
            if (row) break;
            await new Promise((r) => setTimeout(r, 100));
        }
        await new Promise((resolve) => {
            server = app.listen(0, () => {
                baseUrl = `http://127.0.0.1:${server.address().port}/api`;
                resolve();
            });
        });
    });

    after(async () => {
        await new Promise((resolve) => server.close(resolve));
        await new Promise((resolve) => db.close(resolve));
        for (const suffix of ['', '-wal', '-shm', '-journal']) {
            const f = `${testDbFile}${suffix}`;
            if (fs.existsSync(f)) fs.unlinkSync(f);
        }
    });

    it('blocks unauthenticated PII & appointment access', async () => {
        const pRes = await reqJson('/patients');
        assert.equal(pRes.status, 401);

        const aRes = await reqJson('/appointments');
        assert.equal(aRes.status, 401);
    });

    it('logs in admin and seeds a doctor', async () => {
        const login = await reqJson('/admin/verify', { method: 'POST', body: { password: 'admin' } });
        assert.equal(login.status, 200);
        assert.ok(login.data.token);
        adminToken = login.data.token;

        const doc = await reqJson('/doctors', {
            method: 'POST',
            token: adminToken,
            body: { name: 'Dr. Strange', specialty: 'Neurology', experience: 10, consultation_fee: 500 }
        });
        assert.equal(doc.status, 200);
        doctorId = doc.data.id;
    });

    it('rejects weak patient passwords and registers two patients', async () => {
        const weak = await reqJson('/patients', {
            method: 'POST',
            body: { name: 'Weak', email: 'weak@test.com', password: '123' }
        });
        assert.equal(weak.status, 400);

        const pA = await reqJson('/patients', {
            method: 'POST',
            body: { name: 'Alice', email: 'alice@test.com', phone: '9990001111', password: 'password123' }
        });
        assert.equal(pA.status, 200);
        patientAId = pA.data.id;

        const loginA = await reqJson('/login/patient', {
            method: 'POST',
            body: { email: 'alice@test.com', password: 'password123' }
        });
        assert.equal(loginA.status, 200);
        patientAToken = loginA.data.token;

        await reqJson('/patients', {
            method: 'POST',
            body: { name: 'Bob', email: 'bob@test.com', phone: '9990002222', password: 'password123' }
        });
        const loginB = await reqJson('/login/patient', {
            method: 'POST',
            body: { email: 'bob@test.com', password: 'password123' }
        });
        patientBToken = loginB.data.token;
    });

    it('prevents cross-patient IDOR on patients, payments, and appointments', async () => {
        const putOther = await reqJson(`/patients/${patientAId}`, {
            method: 'PUT',
            token: patientBToken,
            body: { name: 'Hacked' }
        });
        assert.equal(putOther.status, 403);

        const soonDate = new Date(Date.now() + 60 * 60 * 1000).toISOString(); // +1h
        const aptRes = await reqJson('/appointments', {
            method: 'POST',
            token: patientAToken,
            body: { doctorId, patientId: patientAId, date: soonDate, reason: 'Checkup' }
        });
        assert.equal(aptRes.status, 200);
        urgentAptId = aptRes.data.id;

        // Mark confirmed & paid in DB to simulate completed checkout
        await new Promise((resolve) => {
            db.run(`UPDATE appointments SET booking_status = 'confirmed', payment_status = 'paid', amount_paid = 500 WHERE id = ?`, [urgentAptId], resolve);
        });

        const payOther = await reqJson(`/appointments/${urgentAptId}/payment`, { token: patientBToken });
        assert.equal(payOther.status, 403);

        const delOther = await reqJson(`/appointments/${urgentAptId}`, { method: 'DELETE', token: patientBToken });
        assert.equal(delOther.status, 404);
    });

    it('flags urgent admin reschedule, notifies patient, and tracks acknowledgment', async () => {
        const movedDate = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString();
        const resched = await reqJson(`/appointments/${urgentAptId}/reschedule`, {
            method: 'PUT',
            token: adminToken,
            body: { newDate: movedDate, reason: 'Doctor in surgery' }
        });
        assert.equal(resched.status, 200);
        assert.equal(resched.data.is_urgent, 1);
        assert.equal(resched.data.change_status, 'pending_patient_response');

        const notifs = await reqJson('/notifications', { token: patientAToken });
        assert.equal(notifs.status, 200);
        assert.ok(notifs.data.length >= 1);
        assert.equal(notifs.data[0].is_urgent, 1);

        const ack = await reqJson(`/appointments/${urgentAptId}/acknowledge`, {
            method: 'POST',
            token: patientAToken
        });
        assert.equal(ack.status, 200);
        assert.equal(ack.data.change_status, 'acknowledged');
    });

    it('enforces 24h rescheduling fee rule (10% <=24h, free >24h)', async () => {
        // 1. <= 24h reschedule requires 10% of 500 = 50
        const newUrgentSlot = new Date(Date.now() + 5 * 60 * 60 * 1000).toISOString();
        const lateResched = await reqJson(`/appointments/${urgentAptId}/reschedule`, {
            method: 'PUT',
            token: patientAToken,
            body: { newDate: newUrgentSlot }
        });
        assert.equal(lateResched.status, 200);
        assert.equal(lateResched.data.requiresFee, true);
        assert.equal(lateResched.data.feeAmount, 50);

        // 2. > 24h reschedule is free
        const farDate = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
        const farApt = await reqJson('/appointments', {
            method: 'POST',
            token: patientAToken,
            body: { doctorId, patientId: patientAId, date: farDate, reason: 'Followup' }
        });
        futureAptId = farApt.data.id;
        await new Promise((resolve) => {
            db.run(`UPDATE appointments SET booking_status = 'confirmed', payment_status = 'paid', amount_paid = 500 WHERE id = ?`, [futureAptId], resolve);
        });

        const farNewDate = new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString();
        const freeResched = await reqJson(`/appointments/${futureAptId}/reschedule`, {
            method: 'PUT',
            token: patientAToken,
            body: { newDate: farNewDate }
        });
        assert.equal(freeResched.status, 200);
        assert.equal(freeResched.data.requiresFee, false);
        assert.equal(freeResched.data.date, farNewDate);
    });

    it('marks refund_status = requested when patient cancels a paid appointment', async () => {
        const cancelRes = await reqJson(`/appointments/${futureAptId}/patient-cancel`, {
            method: 'POST',
            token: patientAToken
        });
        assert.equal(cancelRes.status, 200);
        assert.equal(cancelRes.data.status, 'Cancelled');
        assert.equal(cancelRes.data.refund_status, 'requested');
    });

    it('auto-confirms payment in test mode (full + remainder)', async () => {
        const slotDate = new Date(Date.now() + 96 * 60 * 60 * 1000).toISOString();
        const aptRes = await reqJson('/appointments', {
            method: 'POST',
            token: patientAToken,
            body: { doctorId, patientId: patientAId, date: slotDate, reason: 'Auto-confirm test' }
        });
        assert.equal(aptRes.status, 200);
        const testAptId = aptRes.data.id;

        const partialAuto = await reqJson('/payments/test-auto-confirm', {
            method: 'POST',
            token: patientAToken,
            body: { appointment_id: testAptId, payment_type: 'partial', amount: 10000 }
        });
        assert.equal(partialAuto.status, 200);
        assert.equal(partialAuto.data.confirmed, true);
        assert.equal(partialAuto.data.payment_status, 'partial');

        const remAuto = await reqJson('/payments/test-auto-confirm', {
            method: 'POST',
            token: patientAToken,
            body: { appointment_id: testAptId, payment_type: 'remainder' }
        });
        assert.equal(remAuto.status, 200);
        assert.equal(remAuto.data.payment_status, 'paid');
    });
});
