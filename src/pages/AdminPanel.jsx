import React, { useState } from 'react';
import { Save } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useToast } from '../components/UI/Toast';

const AdminPanel = () => {
    const { state, dispatch, authFetch, API_BASE } = useApp();
    const { addToast } = useToast();
    const [draftSettings, setDraftSettings] = useState(null);
    const settings = draftSettings ?? state.clinicSettings;

    const handleSubmit = async (e) => {
        e.preventDefault();
        try {
            const res = await dispatch({ type: 'UPDATE_SETTINGS', payload: settings });
            if (res?.error) throw new Error(res.error);
            setDraftSettings(null);
            addToast('Settings saved successfully!', 'success');
        } catch (err) {
            addToast('Failed to save settings: ' + (err?.message || 'Unknown error'), 'error');
        }
    };

    const inputStyle = {
        width: '100%',
        padding: '0.75rem',
        borderRadius: '8px',
        border: '1px solid hsl(var(--border))',
        background: 'hsl(var(--surface))',
        color: 'hsl(var(--text-main))'
    };

    return (
        <div style={{ maxWidth: '600px' }}>
            <div className="page-header">
                <h1 style={{ fontSize: '2rem', fontWeight: 700, margin: 0 }}>Admin Settings</h1>
            </div>

            <div className="card">
                <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                    <div>
                        <label htmlFor="clinic-name" style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 500 }}>Clinic Name</label>
                        <input
                            id="clinic-name"
                            type="text"
                            value={settings.name || ''}
                            onChange={(e) => setDraftSettings({ ...settings, name: e.target.value })}
                            style={inputStyle}
                        />
                    </div>

                    <div className="form-row">
                        <div style={{ flex: 1 }}>
                            <label htmlFor="hours-start" style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 500 }}>Working Hours Start</label>
                            <input
                                id="hours-start"
                                type="time"
                                value={settings.workingHoursStart || '09:00'}
                                onChange={(e) => setDraftSettings({ ...settings, workingHoursStart: e.target.value })}
                                style={inputStyle}
                            />
                        </div>
                        <div style={{ flex: 1 }}>
                            <label htmlFor="hours-end" style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 500 }}>Working Hours End</label>
                            <input
                                id="hours-end"
                                type="time"
                                value={settings.workingHoursEnd || '17:00'}
                                onChange={(e) => setDraftSettings({ ...settings, workingHoursEnd: e.target.value })}
                                style={inputStyle}
                            />
                        </div>
                    </div>

                    <div className="form-row">
                        <div style={{ flex: 1 }}>
                            <label htmlFor="break-start" style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 500 }}>Break Start</label>
                            <input
                                id="break-start"
                                type="time"
                                value={settings.breakStart || ''}
                                onChange={(e) => setDraftSettings({ ...settings, breakStart: e.target.value })}
                                style={inputStyle}
                            />
                        </div>
                        <div style={{ flex: 1 }}>
                            <label htmlFor="break-end" style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 500 }}>Break End</label>
                            <input
                                id="break-end"
                                type="time"
                                value={settings.breakEnd || ''}
                                onChange={(e) => setDraftSettings({ ...settings, breakEnd: e.target.value })}
                                style={inputStyle}
                            />
                        </div>
                    </div>

                    <div className="form-row">
                        <div style={{ flex: 1 }}>
                            <label htmlFor="slot-duration" style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 500 }}>Appointment Slot Duration</label>
                            <select
                                id="slot-duration"
                                value={settings.slotDuration || 30}
                                onChange={(e) => setDraftSettings({ ...settings, slotDuration: parseInt(e.target.value, 10) })}
                                style={inputStyle}
                            >
                                <option value={15}>15 Minutes</option>
                                <option value={20}>20 Minutes</option>
                                <option value={30}>30 Minutes</option>
                                <option value={45}>45 Minutes</option>
                                <option value={60}>1 Hour</option>
                            </select>
                        </div>
                        <div style={{ flex: 1 }}>
                            <label htmlFor="default-fee" style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 500 }}>Global Default Consultation Fee (₹)</label>
                            <input
                                id="default-fee"
                                required
                                type="number"
                                min="0"
                                step="0.01"
                                value={settings.defaultConsultationFee !== undefined ? settings.defaultConsultationFee : 50.0}
                                onChange={(e) => setDraftSettings({ ...settings, defaultConsultationFee: parseFloat(e.target.value) || 0 })}
                                style={inputStyle}
                            />
                        </div>
                    </div>

                    <div>
                        <label htmlFor="reschedule-fee-pct" style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 500 }}>Late Rescheduling Fee (% of Doctor Fee within 24h)</label>
                        <input
                            id="reschedule-fee-pct"
                            required
                            type="number"
                            min="0"
                            max="100"
                            step="1"
                            value={settings.reschedulingFeePercent !== undefined ? settings.reschedulingFeePercent : 10}
                            onChange={(e) => setDraftSettings({ ...settings, reschedulingFeePercent: parseFloat(e.target.value) || 0 })}
                            style={inputStyle}
                        />
                    </div>

                    <div style={{ paddingTop: '1rem', borderTop: '1px solid hsl(var(--border))' }}>
                        <button type="submit" className="btn btn-primary">
                            <Save size={20} />
                            Save Settings
                        </button>
                    </div>
                </form>
            </div>

            <div className="card" style={{ marginTop: '2rem' }}>
                <h3 style={{ fontSize: '1.25rem', fontWeight: 600, marginBottom: '1rem' }}>Change Admin Password</h3>
                <form onSubmit={async (e) => {
                    e.preventDefault();
                    const newPassword = e.target.password.value;
                    if (!newPassword || newPassword.length < 6) {
                        addToast('Password must be at least 6 characters.', 'error');
                        return;
                    }

                    try {
                        const res = await authFetch(`${API_BASE}/admin/password`, {
                            method: 'PUT',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ newPassword })
                        });
                        const data = await res.json().catch(() => ({}));
                        if (res.ok) {
                            addToast('Password updated successfully.', 'success');
                            e.target.reset();
                        } else {
                            addToast(data.error || 'Failed to update password.', 'error');
                        }
                    } catch {
                        addToast('Error updating password.', 'error');
                    }
                }} className="form-row" style={{ alignItems: 'flex-end' }}>
                    <div style={{ flex: 1 }}>
                        <label htmlFor="new-admin-password" style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 500 }}>New Password</label>
                        <input
                            id="new-admin-password"
                            name="password"
                            type="password"
                            placeholder="Enter new password (min 6 chars)"
                            required
                            minLength={6}
                            style={inputStyle}
                        />
                    </div>
                    <button type="submit" className="btn btn-primary">Update Password</button>
                </form>
            </div>
        </div>
    );
};

export default AdminPanel;
